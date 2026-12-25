-- 0006 · Atelier éditorial : circuit de rédaction et de validation, registre des sources, alertes, historique,
-- interface de données pour Lawgan. AJOUTS UNIQUEMENT : aucune table, colonne, contrainte ni donnée n'est supprimée.
--
-- Principes portés par la base (le code de l'application vérifie la même chose, mais la base a le dernier mot) :
--   * chaque changement de statut est fait au nom d'une personne identifiée (réglage de transaction lc.actor)
--     qui détient la permission requise pour le pays ET pour chacune des juridictions de la fiche ;
--   * le texte ne se modifie qu'en brouillon, en rédaction ou après une demande de corrections ;
--   * valider exige : un validateur différent de l'auteur, une relecture juridique approuvée, une validation
--     approuvée avec la liste de contrôle complète, chaque extrait cité confirmé par le validateur, chaque version
--     de source vérifiée, aucune alerte bloquante ; le tout lié à l'empreinte exacte du contenu relu ;
--   * une version publiée ne change jamais : une modification passe par une nouvelle version ;
--   * l'historique (événements, relectures, contrôles d'extraits, notes) est en ajout seul, dans le schéma privé.

-- ---------------------------------------------------------------- Outils communs
create or replace function private.append_only() returns trigger language plpgsql as $$
begin
  raise exception 'Historique éditorial en ajout seul : % refusé sur %', tg_op, tg_table_name using errcode = 'insufficient_privilege';
end $$;

-- Personne au nom de laquelle la transaction agit (posée par l'application : set_config('lc.actor', id, true)).
create or replace function content.current_actor() returns uuid language sql stable as $$
  select nullif(current_setting('lc.actor', true), '')::uuid
$$;

-- Attributions effectivement utilisables : compte actif et vérifié, attribution non expirée,
-- second facteur actif si le rôle l'exige. (La fraîcheur de la session est contrôlée par l'application.)
create or replace view private.effective_grants as
select ur.user_id, rp.permission_key, r.scope, ur.country_id, ur.jurisdiction_id
from private.user_roles ur
join private.users u on u.id = ur.user_id
join private.roles r on r.key = ur.role_key
join private.role_permissions rp on rp.role_key = ur.role_key
where u.status = 'active' and u.email_verified
  and (ur.expires_at is null or ur.expires_at > now())
  and (not r.requires_mfa or u.two_factor_enabled);

-- La personne détient-elle la permission pour ce pays et CHACUNE de ces juridictions ?
-- Attribution globale ou par pays entier : couvre tout le pays. Attributions limitées à des juridictions :
-- elles doivent couvrir chacune des juridictions visées (une fiche sans juridiction n'est couverte que par le pays).
create or replace function private.actor_can(p_user uuid, p_perm text, p_country uuid, p_jurisdictions uuid[])
returns boolean language sql stable as $$
  with g as (select * from private.effective_grants where user_id = p_user and permission_key = p_perm)
  select p_user is not null and (
    exists (select 1 from g where g.scope = 'global' or (g.country_id = p_country and g.jurisdiction_id is null))
    or (coalesce(cardinality(p_jurisdictions), 0) > 0 and not exists (
          select 1 from unnest(p_jurisdictions) j(id)
          where not exists (select 1 from g where g.country_id = p_country and g.jurisdiction_id = j.id)))
  )
$$;

create or replace function content.content_jurisdiction_ids(p_content uuid) returns uuid[] language sql stable as $$
  select coalesce(array_agg(jurisdiction_id order by jurisdiction_id), '{}') from content.legal_content_jurisdictions where content_id = p_content
$$;

create or replace function private.actor_can_content(p_user uuid, p_perm text, p_content uuid) returns boolean language sql stable as $$
  select private.actor_can(p_user, p_perm, c.country_id, content.content_jurisdiction_ids(c.id))
  from content.legal_contents c where c.id = p_content
$$;

-- ---------------------------------------------------------------- Fiches : métadonnées complémentaires
alter table content.legal_contents add column subcategory text check (subcategory is null or length(subcategory) between 2 and 80);
alter table content.legal_contents add column priority smallint not null default 3 check (priority between 1 and 4); -- 1 = urgente
alter table content.legal_contents add column created_by uuid;

-- Région / territoire d'application quand il est plus précis que la juridiction (ex. une seule Région).
create table content.legal_content_territories (
  content_id   uuid not null references content.legal_contents(id) on delete cascade,
  territory_id uuid not null references content.territories(id) on delete restrict,
  primary key (content_id, territory_id)
);
create or replace function content.check_content_territory_country() returns trigger language plpgsql as $$
begin
  if (select country_id from content.legal_contents where id = new.content_id)
     is distinct from (select country_id from content.territories where id = new.territory_id) then
    raise exception 'Territoire d''un autre pays que la fiche' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger legal_content_territories_ck before insert or update on content.legal_content_territories
  for each row execute function content.check_content_territory_country();

-- ---------------------------------------------------------------- Versions : champs du modèle éditorial
-- Section E « Droits et obligations » : colonne dédiée (la liste des clés de « sections » est verrouillée par une
-- contrainte de 0002 qu'on ne retire pas sans autorisation).
alter table content.legal_content_versions add column legal_issue text not null default '' check (length(legal_issue) <= 500);
alter table content.legal_content_versions add column rights_obligations text not null default '';
alter table content.legal_content_versions add column change_summary text not null default '' check (length(change_summary) <= 1000);
alter table content.legal_content_versions add column based_on_id uuid references content.legal_content_versions(id) on delete restrict;
alter table content.legal_content_versions add column reviewed_by uuid;
alter table content.legal_content_versions add column reviewed_at timestamptz;
alter table content.legal_content_versions add column status_changed_at timestamptz not null default now();
alter table content.legal_content_versions add column legacy_ref text check (legacy_ref is null or legacy_ref ~ '^v1:[a-z0-9-]+:[a-z]{2}$');
alter table content.legal_content_versions add constraint versions_reviewer_not_author_ck
  check (reviewed_by is null or author_id is null or reviewed_by <> author_id);
create unique index legal_content_versions_legacy_ux on content.legal_content_versions(legacy_ref) where legacy_ref is not null;
create index legal_content_versions_status_ix on content.legal_content_versions(status, status_changed_at);

-- Lien vers une source : précision de la sous-section quand la section n'a pas de clé propre (E, problème juridique).
alter table content.legal_content_version_sources add column section_detail text
  check (section_detail is null or section_detail in ('rights_obligations', 'legal_issue'));

-- ---------------------------------------------------------------- Registre des sources : vérification
alter table content.legal_sources add column verification_status text not null default 'unverified'
  check (verification_status in ('unverified', 'verified', 'to_recheck', 'unreachable'));
alter table content.legal_sources add column last_checked_at timestamptz;
alter table content.legal_sources add column last_checked_by uuid;
alter table content.legal_sources add column access_note text not null default '' check (length(access_note) <= 1000);
alter table content.legal_sources add column created_by uuid;

alter table content.legal_source_versions add column verification_status text not null default 'unverified'
  check (verification_status in ('unverified', 'verified', 'disputed'));
alter table content.legal_source_versions add column verified_at timestamptz;
alter table content.legal_source_versions add column verified_by uuid;
alter table content.legal_source_versions add column verification_note text not null default '' check (length(verification_note) <= 2000);
alter table content.legal_source_versions add constraint source_versions_verified_trace_ck
  check (verification_status = 'unverified' or (verified_at is not null and verified_by is not null));
alter table content.legal_source_versions add constraint source_versions_four_eyes_ck
  check (verified_by is null or retrieved_by is null or verified_by <> retrieved_by);

-- Vérifier une version de source : relecteur ou validateur du pays, jamais la personne qui l'a saisie.
create or replace function content.source_version_verification() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
  src record;
begin
  select country_id, jurisdiction_id into src from content.legal_sources where id = new.source_id;
  if tg_op = 'INSERT' then
    if new.verification_status <> 'unverified' or new.verified_by is not null then
      raise exception 'Une version de source naît « non vérifiée »' using errcode = 'check_violation';
    end if;
    new.retrieved_by := coalesce(new.retrieved_by, actor);
    return new;
  end if;
  if (new.verification_status, new.verification_note) is distinct from (old.verification_status, old.verification_note)
     or new.verified_by is distinct from old.verified_by or new.verified_at is distinct from old.verified_at then
    if actor is null or not (
         private.actor_can(actor, 'content.review', src.country_id, case when src.jurisdiction_id is null then '{}'::uuid[] else array[src.jurisdiction_id] end)
      or private.actor_can(actor, 'content.validate', src.country_id, case when src.jurisdiction_id is null then '{}'::uuid[] else array[src.jurisdiction_id] end)) then
      raise exception 'Vérification refusée : permission de relecture ou de validation requise pour ce pays' using errcode = 'insufficient_privilege';
    end if;
    if actor = old.retrieved_by then
      raise exception 'Quatre yeux : la personne qui a saisi la version de la source ne peut pas la vérifier' using errcode = 'check_violation';
    end if;
    new.verified_by := actor;
    new.verified_at := now();
  end if;
  return new;
end $$;
create trigger legal_source_versions_verification before insert or update on content.legal_source_versions
  for each row execute function content.source_version_verification();

-- ---------------------------------------------------------------- Anciennes citations (fiches importées de la v1)
-- Les 18 fiches de l'ancien site citaient des pages entières, sans article, sans extrait ni date de vigueur.
-- On conserve ces liens TELS QUELS, sans inventer de version de source : ils ne comptent jamais pour valider.
create table content.legacy_source_citations (
  id         uuid primary key default gen_random_uuid(),
  version_id uuid not null references content.legal_content_versions(id) on delete restrict,
  source_id  uuid not null references content.legal_sources(id) on delete restrict,
  legacy_label text not null check (legacy_label in ('officiel', 'info')),   -- étiquette de l'ancien site (non vérifiée)
  legacy_title text not null,
  created_at timestamptz not null default now(),
  unique (version_id, source_id)
);

-- ---------------------------------------------------------------- Empreinte du contenu relu
-- Toute relecture, validation ou confirmation d'extrait est liée à l'empreinte exacte du contenu et de ses
-- citations : un changement après coup rend la relecture caduque.
-- « security definer » : la vue Lawgan l'appelle pour le rôle de lecture, qui ne lit pas les tables brutes ;
-- la fonction ne renvoie qu'une empreinte, jamais le contenu.
create or replace function content.version_fingerprint(p_version uuid) returns text
language sql stable security definer set search_path = pg_catalog, content as $$
  select md5(jsonb_build_array(
    v.title, v.summary, v.legal_issue, v.sections, v.rights_obligations, v.keywords, v.valid_from, v.valid_to,
    v.language_code, v.translation_of_id,
    (select coalesce(jsonb_agg(jsonb_build_array(s.source_version_id, s.section, s.section_detail, s.pinpoint, s.supporting_excerpt)
                     order by s.source_version_id, s.section, s.pinpoint), '[]'::jsonb)
       from content.legal_content_version_sources s where s.version_id = v.id)
  )::text)
  from content.legal_content_versions v where v.id = p_version
$$;

-- ---------------------------------------------------------------- Relectures et validations (privées)
create table private.editorial_reviews (
  id          uuid primary key default gen_random_uuid(),
  version_id  uuid not null references content.legal_content_versions(id) on delete restrict,
  reviewer_id uuid not null references private.users(id) on delete restrict,
  kind        text not null check (kind in ('source_check', 'legal_review', 'legal_validation')),
  decision    text not null check (decision in ('approve', 'request_changes', 'reject')),
  checklist   jsonb not null default '{}'::jsonb check (jsonb_typeof(checklist) = 'object'),
  comment     text not null default '' check (length(comment) <= 5000),
  fingerprint text not null default '',
  created_at  timestamptz not null default now(),
  check (decision = 'approve' or length(btrim(comment)) >= 5)   -- une demande de corrections s'explique
);
create index editorial_reviews_version_ix on private.editorial_reviews(version_id, kind, created_at);

-- Liste de contrôle juridique avant publication (clés obligatoires, valeur « ok » ; « na » seulement pour la
-- qualité de traduction d'une version qui n'est pas une traduction).
create or replace function private.checklist_keys() returns text[] language sql immutable as $$
  select array['references', 'territory', 'temporal_validity', 'conditions', 'exceptions', 'deadlines',
               'sources_consistency', 'clarity', 'translation_quality']
$$;

create or replace function private.editorial_review_check() returns trigger language plpgsql as $$
declare
  v record;
  k text;
  needed text;
begin
  select ve.id, ve.status::text as status, ve.author_id, ve.translation_of_id, ve.content_id into v
    from content.legal_content_versions ve where ve.id = new.version_id;
  if new.reviewer_id is distinct from content.current_actor() then
    raise exception 'La relecture est enregistrée au nom de la personne connectée uniquement' using errcode = 'insufficient_privilege';
  end if;
  if new.reviewer_id = v.author_id then
    raise exception 'Quatre yeux : l''auteur ne relit ni ne valide sa propre version' using errcode = 'check_violation';
  end if;
  needed := case new.kind when 'legal_validation' then 'content.validate' else 'content.review' end;
  if not private.actor_can_content(new.reviewer_id, needed, v.content_id) then
    raise exception 'Relecture refusée : permission % requise pour ce pays et ces juridictions', needed using errcode = 'insufficient_privilege';
  end if;
  if (new.kind = 'source_check' and v.status <> 'source_check')
     or (new.kind in ('legal_review', 'legal_validation') and v.status <> 'in_review') then
    raise exception 'Relecture « % » impossible au statut %', new.kind, v.status using errcode = 'check_violation';
  end if;
  if new.kind = 'legal_validation' and new.decision = 'approve' then
    foreach k in array private.checklist_keys() loop
      if not (new.checklist ->> k = 'ok' or (k = 'translation_quality' and v.translation_of_id is null and new.checklist ->> k = 'na')) then
        raise exception 'Liste de contrôle incomplète : point « % » non confirmé', k using errcode = 'check_violation';
      end if;
    end loop;
  end if;
  new.fingerprint := content.version_fingerprint(new.version_id);
  new.created_at := now();
  return new;
end $$;
create trigger editorial_reviews_check before insert on private.editorial_reviews
  for each row execute function private.editorial_review_check();
create trigger editorial_reviews_append_only before update or delete on private.editorial_reviews
  for each row execute function private.append_only();

-- Contrôle de chaque extrait cité : le validateur confirme que la source dit bien ce que la fiche affirme.
create table private.citation_checks (
  id                uuid primary key default gen_random_uuid(),
  version_id        uuid not null references content.legal_content_versions(id) on delete restrict,
  source_version_id uuid not null references content.legal_source_versions(id) on delete restrict,
  section           text not null,
  pinpoint          text not null default '',
  checked_by        uuid not null references private.users(id) on delete restrict,
  verdict           text not null check (verdict in ('confirmed', 'not_supported', 'outdated', 'contradiction')),
  comment           text not null default '' check (length(comment) <= 2000),
  fingerprint       text not null default '',
  created_at        timestamptz not null default now()
);
create index citation_checks_version_ix on private.citation_checks(version_id, checked_by, created_at);

create or replace function private.citation_check_check() returns trigger language plpgsql as $$
declare v record;
begin
  select ve.status::text as status, ve.author_id, ve.content_id into v from content.legal_content_versions ve where ve.id = new.version_id;
  if new.checked_by is distinct from content.current_actor() then
    raise exception 'Le contrôle est enregistré au nom de la personne connectée uniquement' using errcode = 'insufficient_privilege';
  end if;
  if new.checked_by = v.author_id then
    raise exception 'Quatre yeux : l''auteur ne contrôle pas ses propres extraits' using errcode = 'check_violation';
  end if;
  if not (private.actor_can_content(new.checked_by, 'content.validate', v.content_id)
          or private.actor_can_content(new.checked_by, 'content.review', v.content_id)) then
    raise exception 'Contrôle refusé : permission de relecture ou de validation requise' using errcode = 'insufficient_privilege';
  end if;
  if v.status not in ('source_check', 'in_review') then
    raise exception 'Contrôle d''extrait impossible au statut %', v.status using errcode = 'check_violation';
  end if;
  if not exists (select 1 from content.legal_content_version_sources s
                 where s.version_id = new.version_id and s.source_version_id = new.source_version_id
                   and s.section = new.section and s.pinpoint = new.pinpoint) then
    raise exception 'Cet extrait n''est pas cité par cette version' using errcode = 'check_violation';
  end if;
  new.fingerprint := content.version_fingerprint(new.version_id);
  new.created_at := now();
  return new;
end $$;
create trigger citation_checks_check before insert on private.citation_checks
  for each row execute function private.citation_check_check();
create trigger citation_checks_append_only before update or delete on private.citation_checks
  for each row execute function private.append_only();

-- Notes internes : jamais publiques, jamais transmises à Lawgan, en ajout seul.
create table private.editorial_notes (
  id         uuid primary key default gen_random_uuid(),
  content_id uuid not null references content.legal_contents(id) on delete restrict,
  version_id uuid references content.legal_content_versions(id) on delete restrict,
  author_id  uuid references private.users(id) on delete restrict,   -- null = note du système (import)
  body       text not null check (length(btrim(body)) between 2 and 5000),
  created_at timestamptz not null default now()
);
create index editorial_notes_content_ix on private.editorial_notes(content_id, created_at);
create trigger editorial_notes_append_only before update or delete on private.editorial_notes
  for each row execute function private.append_only();

-- ---------------------------------------------------------------- Alertes de révision
create table private.editorial_alerts (
  id                uuid primary key default gen_random_uuid(),
  content_id        uuid not null references content.legal_contents(id) on delete restrict,
  version_id        uuid references content.legal_content_versions(id) on delete restrict,
  source_id         uuid references content.legal_sources(id) on delete restrict,
  kind              text not null check (kind in (
    'review_due', 'review_overdue', 'source_recheck', 'source_new_version', 'source_unreachable', 'source_obsolete',
    'legal_change_reported', 'contradiction', 'translation_late', 'validation_renewal')),
  blocking          boolean not null default false,
  details           text not null default '' check (length(details) <= 2000),
  raised_by         uuid references private.users(id) on delete restrict,   -- null = contrôle automatique
  raised_at         timestamptz not null default now(),
  resolved_at       timestamptz,
  resolved_by       uuid references private.users(id) on delete restrict,
  resolution        text check (resolution is null or length(btrim(resolution)) >= 5),
  check ((resolved_at is null) = (resolved_by is null) and (resolved_at is null) = (resolution is null))
);
create unique index editorial_alerts_open_ux on private.editorial_alerts
  (kind, content_id, coalesce(version_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(source_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where resolved_at is null;
create index editorial_alerts_open_ix on private.editorial_alerts(content_id) where resolved_at is null;

-- Une alerte ne se modifie que pour être résolue, une seule fois, par une personne autorisée sur la fiche.
create or replace function private.editorial_alert_guard() returns trigger language plpgsql as $$
declare actor uuid := content.current_actor();
begin
  if tg_op = 'DELETE' then
    raise exception 'Une alerte ne se supprime pas : elle se résout' using errcode = 'insufficient_privilege';
  end if;
  if old.resolved_at is not null
     or (new.kind, new.content_id, new.version_id, new.source_id, new.blocking, new.details, new.raised_by, new.raised_at)
        is distinct from (old.kind, old.content_id, old.version_id, old.source_id, old.blocking, old.details, old.raised_by, old.raised_at) then
    raise exception 'Alerte : seule sa résolution peut être enregistrée' using errcode = 'check_violation';
  end if;
  if new.resolved_by is distinct from actor or not (
       private.actor_can_content(actor, 'content.review', new.content_id)
    or private.actor_can_content(actor, 'content.validate', new.content_id)) then
    raise exception 'Résolution refusée : permission de relecture ou de validation requise' using errcode = 'insufficient_privilege';
  end if;
  new.resolved_at := now();
  return new;
end $$;
create trigger editorial_alerts_guard before update or delete on private.editorial_alerts
  for each row execute function private.editorial_alert_guard();

-- ---------------------------------------------------------------- Journal des événements éditoriaux
create table private.editorial_events (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  content_id  uuid not null,
  version_id  uuid,
  kind        text not null check (kind in ('created', 'status', 'edited', 'citation_added', 'citation_removed')),
  from_status text,
  to_status   text,
  actor_id    uuid,
  fingerprint text,
  note        text check (note is null or length(note) <= 2000)
);
create index editorial_events_content_ix on private.editorial_events(content_id, at);
create index editorial_events_actor_ix on private.editorial_events(actor_id, at);
create trigger editorial_events_append_only before update or delete on private.editorial_events
  for each row execute function private.append_only();
create trigger editorial_events_no_truncate before truncate on private.editorial_events
  for each statement execute function private.append_only();

-- ---------------------------------------------------------------- Cycle de vie (remplace la version de 0002)
create or replace function content.version_lifecycle() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
  allowed text[];
  needed text;
  content_country uuid;
  juris uuid[];
  freq smallint;
  fp text;
  since timestamptz;
  bad text;
  editable constant text[] := array['draft', 'writing', 'changes_requested'];
  content_changed boolean;
begin
  select c.country_id, c.review_frequency_months into content_country, freq
    from content.legal_contents c where c.id = new.content_id;
  juris := content.content_jurisdiction_ids(new.content_id);

  if not exists (select 1 from content.country_languages cl
                 where cl.country_id = content_country and cl.language_code = new.language_code and cl.enabled) then
    raise exception 'Langue % non activée pour le pays de cette fiche', new.language_code using errcode = 'check_violation';
  end if;
  if new.translation_of_id is not null and not exists (
       select 1 from content.legal_content_versions s
       where s.id = new.translation_of_id and s.content_id = new.content_id and s.language_code <> new.language_code) then
    raise exception 'Une traduction doit viser une autre langue de la même fiche' using errcode = 'check_violation';
  end if;
  if new.based_on_id is not null and not exists (
       select 1 from content.legal_content_versions s where s.id = new.based_on_id and s.content_id = new.content_id) then
    raise exception 'Une nouvelle version dérive d''une version de la même fiche' using errcode = 'check_violation';
  end if;

  -- ------------------------------------------------------------ Création
  if tg_op = 'INSERT' then
    if new.origin = 'import_v1' then
      -- Ancienne fiche importée : conservée telle quelle, « à revalider », jamais publiable en l'état.
      if new.status::text <> 'to_revalidate' or new.author_id is not null or new.verified_at is not null then
        raise exception 'Une fiche importée arrive « à revalider », sans auteur ni date de vérification juridique'
          using errcode = 'check_violation';
      end if;
    else
      if new.status::text <> 'draft' then
        raise exception 'Une version naît en brouillon ; la validation suit le circuit de relecture' using errcode = 'check_violation';
      end if;
      if not private.actor_can(actor, 'content.create', content_country, juris) then
        raise exception 'Création refusée : permission content.create requise pour ce pays et ces juridictions'
          using errcode = 'insufficient_privilege';
      end if;
      new.author_id := actor;   -- l'auteur est toujours la personne connectée (pas de quatre yeux contournable)
    end if;
    new.validated_by := null; new.validated_at := null; new.validation_note := null;
    new.reviewed_by := null; new.reviewed_at := null; new.published_at := null;
    new.verified_at := null; new.review_due_at := null;
    new.status_changed_at := now();
    return new;
  end if;

  -- ------------------------------------------------------------ Modification
  if actor is null then
    raise exception 'Modification refusée : personne non identifiée (lc.actor)' using errcode = 'insufficient_privilege';
  end if;

  content_changed := (new.title, new.summary, new.legal_issue, new.sections, new.rights_obligations, new.keywords,
                      new.valid_from, new.valid_to, new.change_summary)
           is distinct from (old.title, old.summary, old.legal_issue, old.sections, old.rights_obligations, old.keywords,
                      old.valid_from, old.valid_to, old.change_summary);
  if (new.language_code, new.content_id, new.version_no, new.author_id, new.translation_of_id, new.origin, new.based_on_id, new.legacy_ref, new.created_at)
     is distinct from (old.language_code, old.content_id, old.version_no, old.author_id, old.translation_of_id, old.origin, old.based_on_id, old.legacy_ref, old.created_at) then
    raise exception 'Identité de la version non modifiable' using errcode = 'check_violation';
  end if;
  if content_changed then
    if not (old.status::text = any(editable)) or new.status <> old.status then
      raise exception 'Version figée : le texte ne se modifie qu''en brouillon, en rédaction ou après une demande de corrections (statut actuel : %)', old.status
        using errcode = 'check_violation';
    end if;
    if not private.actor_can(actor, 'content.edit', content_country, juris) then
      raise exception 'Modification refusée : permission content.edit requise pour ce pays et ces juridictions' using errcode = 'insufficient_privilege';
    end if;
  end if;

  -- Champs de traçabilité : jamais saisis à la main, posés par les transitions ci-dessous.
  new.validated_by := old.validated_by; new.validated_at := old.validated_at;
  new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
  new.published_at := old.published_at; new.verified_at := old.verified_at; new.review_due_at := old.review_due_at;
  new.status_changed_at := old.status_changed_at;
  if old.status <> 'validated' then new.validation_note := old.validation_note; end if;

  if new.status = old.status then
    return new;
  end if;

  allowed := case old.status::text
    when 'draft'             then array['writing', 'source_check', 'archived']
    when 'writing'           then array['draft', 'source_check', 'archived']
    when 'source_check'      then array['writing', 'in_review', 'changes_requested', 'archived']
    when 'in_review'         then array['validated', 'changes_requested', 'archived']
    when 'changes_requested' then array['writing', 'archived']
    when 'validated'         then array['published', 'changes_requested', 'archived']
    when 'published'         then array['to_revalidate', 'archived']
    when 'to_revalidate'     then array['archived']
    else array[]::text[]
  end;
  if not (new.status::text = any(allowed)) then
    raise exception 'Transition interdite : % → %', old.status, new.status using errcode = 'check_violation';
  end if;

  needed := case new.status::text
    when 'draft' then 'content.edit'
    when 'writing' then 'content.edit'
    when 'source_check' then 'content.submit_review'
    when 'in_review' then 'content.review'
    when 'changes_requested' then case when old.status::text = 'validated' then 'content.validate' else 'content.review' end
    when 'validated' then 'content.validate'
    when 'published' then 'content.publish'
    when 'to_revalidate' then 'content.flag'
    when 'archived' then case when old.status::text in ('draft', 'writing') then 'content.edit' else 'content.archive' end
  end;
  if not private.actor_can(actor, needed, content_country, juris) then
    raise exception 'Action refusée : permission % requise pour ce pays et chacune des juridictions de la fiche', needed
      using errcode = 'insufficient_privilege';
  end if;

  fp := content.version_fingerprint(new.id);
  since := old.status_changed_at;   -- moment où la version est entrée dans son statut actuel

  -- Soumission à la vérification des sources : fiche complète et au moins une citation.
  if new.status::text = 'source_check' then
    if new.valid_from is null or length(btrim(new.summary)) < 20 then
      raise exception 'Soumission refusée : résumé public (20 caractères au moins) et date d''application requis' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from content.legal_content_version_sources where version_id = new.id) then
      raise exception 'Soumission refusée : aucune source citée' using errcode = 'check_violation';
    end if;
  end if;

  -- Fin de la vérification des sources : contrôle approuvé sur ce contenu exact, sources vérifiées.
  if new.status::text = 'in_review' then
    if new.author_id = actor then
      raise exception 'Quatre yeux : l''auteur ne vérifie pas ses propres sources' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from private.editorial_reviews r where r.version_id = new.id and r.kind = 'source_check'
                   and r.decision = 'approve' and r.reviewer_id = actor and r.created_at >= since and r.fingerprint = fp) then
      raise exception 'Passage en relecture refusé : vérification des sources non approuvée pour ce contenu' using errcode = 'check_violation';
    end if;
    select string_agg(s.title, ' ; ') into bad
      from content.legal_content_version_sources vs
      join content.legal_source_versions sv on sv.id = vs.source_version_id
      join content.legal_sources s on s.id = sv.source_id
     where vs.version_id = new.id and (sv.verification_status <> 'verified' or s.status <> 'active');
    if bad is not null then
      raise exception 'Passage en relecture refusé : versions de sources non vérifiées ou inactives (%)', bad using errcode = 'check_violation';
    end if;
  end if;

  -- Validation juridique humaine.
  if new.status::text = 'validated' then
    if new.author_id = actor then
      raise exception 'Quatre yeux : l''auteur ne valide pas sa propre version' using errcode = 'check_violation';
    end if;
    if new.translation_of_id is not null and not exists (
         select 1 from content.legal_content_versions t where t.id = new.translation_of_id and t.status::text in ('validated', 'published')) then
      raise exception 'Traduction : la version de référence doit d''abord être validée' using errcode = 'check_violation';
    end if;
    select r.reviewer_id, r.created_at into new.reviewed_by, new.reviewed_at
      from private.editorial_reviews r
     where r.version_id = new.id and r.kind = 'legal_review' and r.decision = 'approve' and r.created_at >= since and r.fingerprint = fp
     order by r.created_at desc limit 1;
    if new.reviewed_by is null then
      raise exception 'Validation refusée : relecture juridique non approuvée pour ce contenu' using errcode = 'check_violation';
    end if;
    if exists (select 1 from private.editorial_reviews r where r.version_id = new.id and r.kind in ('legal_review', 'legal_validation')
               and r.decision <> 'approve' and r.created_at >= since) then
      raise exception 'Validation refusée : une demande de corrections est en cours sur ce contenu' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from private.editorial_reviews r where r.version_id = new.id and r.kind = 'legal_validation'
                   and r.decision = 'approve' and r.reviewer_id = actor and r.created_at >= since and r.fingerprint = fp) then
      raise exception 'Validation refusée : liste de contrôle juridique non remplie par le validateur pour ce contenu' using errcode = 'check_violation';
    end if;
    -- Chaque extrait cité confirmé par le validateur (dernier avis donné depuis l'entrée en relecture).
    select string_agg(coalesce(nullif(vs.pinpoint, ''), vs.section), ' ; ') into bad
      from content.legal_content_version_sources vs
     where vs.version_id = new.id and coalesce((
       select c.verdict from private.citation_checks c
        where c.version_id = vs.version_id and c.source_version_id = vs.source_version_id and c.section = vs.section
          and c.pinpoint = vs.pinpoint and c.checked_by = actor and c.created_at >= since and c.fingerprint = fp
        order by c.created_at desc limit 1), '') <> 'confirmed';
    if bad is not null then
      raise exception 'Validation refusée : extraits non confirmés par le validateur (%)', bad using errcode = 'check_violation';
    end if;
    -- Aucune source officielle citée ne doit être obsolète à la date d'application.
    select string_agg(s.title, ' ; ') into bad
      from content.legal_content_version_sources vs
      join content.legal_source_versions sv on sv.id = vs.source_version_id
      join content.legal_sources s on s.id = sv.source_id
     where vs.version_id = new.id and (sv.verification_status <> 'verified' or s.status <> 'active'
       or (s.is_official and not (sv.in_force_from <= new.valid_from and (sv.in_force_to is null or sv.in_force_to > new.valid_from))));
    if bad is not null then
      raise exception 'Validation refusée : source non vérifiée, inactive ou pas en vigueur à la date d''application (%)', bad using errcode = 'check_violation';
    end if;
    new.validated_by := actor;
    new.validated_at := now();
    new.verified_at := current_date;
    new.review_due_at := (current_date + make_interval(months => freq))::date;
  end if;

  -- Retour en corrections : la validation éventuelle tombe.
  if new.status::text in ('changes_requested', 'writing', 'draft') then
    new.validated_by := null; new.validated_at := null; new.validation_note := null;
    new.reviewed_by := null; new.reviewed_at := null;
    new.verified_at := null; new.review_due_at := null;
  end if;

  if new.status::text = 'published' then
    new.published_at := now();
  end if;

  -- Valider ou publier : aucune alerte bloquante ouverte, au moins une source officielle en vigueur.
  if new.status::text in ('validated', 'published') then
    if exists (select 1 from private.editorial_alerts a where a.resolved_at is null and a.blocking
               and a.content_id = new.content_id and (a.version_id is null or a.version_id = new.id)) then
      raise exception 'Publication bloquée : alerte bloquante ouverte sur cette fiche (contradiction, source obsolète…)' using errcode = 'check_violation';
    end if;
    if not exists (
      select 1
      from content.legal_content_version_sources vs
      join content.legal_source_versions sv on sv.id = vs.source_version_id
      join content.legal_sources s on s.id = sv.source_id
      where vs.version_id = new.id
        and s.is_official and s.status = 'active' and sv.verification_status = 'verified'
        and s.country_id = content_country
        and sv.in_force_from <= new.valid_from
        and (sv.in_force_to is null or sv.in_force_to > new.valid_from)
    ) then
      raise exception 'Validation refusée : aucune source officielle en vigueur au % liée à cette version', new.valid_from
        using errcode = 'check_violation';
    end if;
  end if;

  new.status_changed_at := now();
  return new;
end $$;

-- Journal des événements (après écriture, donc avec les valeurs définitives).
create or replace function content.version_events() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into private.editorial_events (content_id, version_id, kind, to_status, actor_id, fingerprint, note)
    values (new.content_id, new.id, 'created', new.status::text, content.current_actor(), content.version_fingerprint(new.id),
            nullif(current_setting('lc.note', true), ''));
  elsif new.status <> old.status then
    insert into private.editorial_events (content_id, version_id, kind, from_status, to_status, actor_id, fingerprint, note)
    values (new.content_id, new.id, 'status', old.status::text, new.status::text, content.current_actor(),
            content.version_fingerprint(new.id), nullif(current_setting('lc.note', true), ''));
  elsif (new.title, new.summary, new.legal_issue, new.sections, new.rights_obligations, new.keywords, new.valid_from, new.valid_to, new.change_summary)
        is distinct from (old.title, old.summary, old.legal_issue, old.sections, old.rights_obligations, old.keywords, old.valid_from, old.valid_to, old.change_summary) then
    insert into private.editorial_events (content_id, version_id, kind, from_status, to_status, actor_id, fingerprint)
    values (new.content_id, new.id, 'edited', old.status::text, new.status::text, content.current_actor(), content.version_fingerprint(new.id));
  end if;
  return null;
end $$;
create trigger legal_content_versions_events after insert or update on content.legal_content_versions
  for each row execute function content.version_events();

-- Liens vers les sources : modifiables tant que la version n'est pas en relecture juridique, par une personne
-- autorisée à rédiger, et uniquement vers des sources du même pays que la fiche.
create or replace function content.version_sources_frozen() returns trigger language plpgsql as $$
declare
  v record;
  actor uuid := content.current_actor();
begin
  select ve.status::text as status, ve.content_id, c.country_id into v
    from content.legal_content_versions ve join content.legal_contents c on c.id = ve.content_id
   where ve.id = coalesce(new.version_id, old.version_id);
  if v.status not in ('draft', 'writing', 'source_check', 'changes_requested') then
    raise exception 'Sources figées pour une version %', v.status using errcode = 'check_violation';
  end if;
  if not private.actor_can_content(actor, 'content.edit', v.content_id) then
    raise exception 'Citation refusée : permission content.edit requise pour ce pays et ces juridictions' using errcode = 'insufficient_privilege';
  end if;
  if tg_op <> 'DELETE' and (select s.country_id from content.legal_source_versions sv join content.legal_sources s on s.id = sv.source_id
                            where sv.id = new.source_version_id) is distinct from v.country_id then
    raise exception 'Source d''un autre pays que la fiche : les droits de deux pays ne se mélangent jamais' using errcode = 'check_violation';
  end if;
  if tg_op = 'DELETE' then
    insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
    values (v.content_id, old.version_id, 'citation_removed', actor, left(old.section || ' · ' || old.pinpoint, 200));
    return old;
  end if;
  insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
  values (v.content_id, new.version_id, 'citation_added', actor, left(new.section || ' · ' || new.pinpoint, 200));
  return new;
end $$;

-- ---------------------------------------------------------------- Alertes automatiques (signalement, jamais déclassement)
-- Ne change AUCUN statut : une date de révision dépassée signale la fiche pour contrôle humain.
create or replace function private.refresh_editorial_alerts(p_today date default current_date) returns integer
language plpgsql as $$
declare n integer := 0; k integer;
begin
  -- Révision à prévoir dans les 30 jours / dépassée.
  insert into private.editorial_alerts (content_id, version_id, kind, blocking, details)
  select v.content_id, v.id, case when v.review_due_at < p_today then 'review_overdue' else 'review_due' end, false,
         'Révision prévue le ' || to_char(v.review_due_at, 'YYYY-MM-DD')
    from content.legal_content_versions v
   where v.status::text = 'published' and v.review_due_at <= p_today + 30
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Validation à renouveler : validée il y a plus que la fréquence de révision de la fiche.
  insert into private.editorial_alerts (content_id, version_id, kind, blocking, details)
  select v.content_id, v.id, 'validation_renewal', false, 'Validation du ' || to_char(v.validated_at, 'YYYY-MM-DD')
    from content.legal_content_versions v join content.legal_contents c on c.id = v.content_id
   where v.status::text = 'published' and v.validated_at < p_today - make_interval(months => c.review_frequency_months)
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Source à revérifier : version citée non revérifiée depuis plus d'un an.
  insert into private.editorial_alerts (content_id, version_id, source_id, kind, blocking, details)
  select distinct v.content_id, v.id, sv.source_id, 'source_recheck', false, 'Dernière vérification : ' || coalesce(to_char(sv.verified_at, 'YYYY-MM-DD'), 'jamais')
    from content.legal_content_versions v
    join content.legal_content_version_sources vs on vs.version_id = v.id
    join content.legal_source_versions sv on sv.id = vs.source_version_id
   where v.status::text in ('published', 'validated', 'in_review') and (sv.verified_at is null or sv.verified_at < p_today - interval '12 months')
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Nouvelle version d'une source citée : à examiner (bloquant pour une nouvelle validation).
  insert into private.editorial_alerts (content_id, version_id, source_id, kind, blocking, details)
  select distinct v.content_id, v.id, sv.source_id, 'source_new_version', true, 'Nouvelle version : ' || nv.version_label
    from content.legal_content_versions v
    join content.legal_content_version_sources vs on vs.version_id = v.id
    join content.legal_source_versions sv on sv.id = vs.source_version_id
    join content.legal_source_versions nv on nv.source_id = sv.source_id and nv.in_force_from > sv.in_force_from
   where v.status::text in ('published', 'validated', 'in_review', 'source_check')
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Source injoignable / abrogée ou remplacée / version citée plus en vigueur.
  insert into private.editorial_alerts (content_id, version_id, source_id, kind, blocking, details)
  select distinct v.content_id, v.id, s.id,
         case when s.status = 'broken_link' or s.verification_status = 'unreachable' then 'source_unreachable' else 'source_obsolete' end,
         not (s.status = 'broken_link' or s.verification_status = 'unreachable'),
         'Source : ' || left(s.title, 200)
    from content.legal_content_versions v
    join content.legal_content_version_sources vs on vs.version_id = v.id
    join content.legal_source_versions sv on sv.id = vs.source_version_id
    join content.legal_sources s on s.id = sv.source_id
   where v.status::text in ('published', 'validated', 'in_review', 'source_check')
     and (s.status <> 'active' or s.verification_status = 'unreachable' or (sv.in_force_to is not null and sv.in_force_to <= p_today))
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  -- Traduction en retard : la version de référence publiée est plus récente que celle traduite.
  insert into private.editorial_alerts (content_id, version_id, kind, blocking, details)
  select t.content_id, t.id, 'translation_late', false, 'Référence plus récente : version ' || ref.version_no
    from content.legal_content_versions t
    join content.legal_content_versions src on src.id = t.translation_of_id
    join content.legal_content_versions ref on ref.content_id = t.content_id and ref.language_code = src.language_code
                                           and ref.status::text = 'published' and ref.version_no > src.version_no
   where t.status::text = 'published'
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;
  return n;
end $$;

-- ---------------------------------------------------------------- Interface de données pour Lawgan
-- Uniquement des versions publiées, en vigueur, d'un pays actif. Aucun identifiant de personne, aucune note.
create view content.v_lawgan_corpus as
select v.id as version_id, v.content_id, co.iso2 as country, c.slug, cat.slug as category, c.subcategory,
       v.language_code as language, v.version_no, v.title, v.summary, v.legal_issue, v.sections, v.rights_obligations,
       v.keywords, v.valid_from, v.valid_to, v.verified_at, v.review_due_at, v.validated_at, v.published_at,
       'validated_and_published'::text as validation_status,
       (select coalesce(array_agg(j.code order by j.code), '{}') from content.legal_content_jurisdictions lj
          join content.jurisdictions j on j.id = lj.jurisdiction_id where lj.content_id = c.id) as jurisdictions,
       (select coalesce(array_agg(t.code order by t.code), '{}') from content.legal_content_territories lt
          join content.territories t on t.id = lt.territory_id where lt.content_id = c.id) as territories,
       content.version_fingerprint(v.id) as fingerprint
from content.legal_content_versions v
join content.legal_contents c on c.id = v.content_id
join content.countries co on co.id = c.country_id
join content.legal_categories cat on cat.id = c.category_id
where v.status = 'published' and co.status = 'active' and c.archived_at is null
  and v.valid_from <= current_date and (v.valid_to is null or v.valid_to > current_date);

create view content.v_lawgan_citations as
select vs.version_id, vs.section, vs.section_detail, vs.pinpoint, vs.supporting_excerpt,
       s.id as source_id, s.title as source_title, s.kind::text as source_kind, s.is_official, s.reference, s.publisher, s.url,
       s.language_code as source_language, sv.version_label, sv.in_force_from, sv.in_force_to, sv.published_on,
       sv.verification_status
from content.legal_content_version_sources vs
join content.v_lawgan_corpus lc on lc.version_id = vs.version_id
join content.legal_source_versions sv on sv.id = vs.source_version_id
join content.legal_sources s on s.id = sv.source_id;

-- ---------------------------------------------------------------- Droits du rôle de lecture (recherche, Lawgan)
-- Il ne lit plus les versions brutes (brouillons, auteurs, relectures) : seulement les vues publiées et le référentiel.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'loi_claire_content_reader') then
    execute 'revoke all on content.legal_content_versions, content.legal_content_version_sources, content.content_reviews,
             content.legacy_source_citations, content.v_public_versions from loi_claire_content_reader';
    execute 'grant select on content.v_lawgan_corpus, content.v_lawgan_citations to loi_claire_content_reader';
  end if;
end $$;
