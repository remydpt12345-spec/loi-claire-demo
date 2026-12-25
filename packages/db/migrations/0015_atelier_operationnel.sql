-- 0015 · Atelier opérationnel : cycle complet des organismes, dates juridiques des règles, signalements sur les règles,
--        publication jamais par l'auteur.
--
-- Migration ADDITIVE : colonnes, tables, déclencheurs ajoutés ; fonctions et vues remplacées sans retirer de colonne.
-- Aucune ligne existante n'est modifiée ni supprimée ; aucune contrainte existante n'est retirée ou élargie.
-- Retour arrière : migrations/rollback/0015_atelier_operationnel.down.sql.

-- ================================================================ 1. Organismes : cycle complet
-- États lisibles (calculés, la colonne status de 0014 reste inchangée) :
--   brouillon  = candidate + non soumis         · candidat = candidate + soumis à vérification
--   vérifié    = verified + non publié          · publié   = verified + publié (seul état visible du public)
--   suspendu   = suspension en cours (masqué)   · retiré   = withdrawn (définitif)
-- Séparation des personnes : l'auteur (ou le dernier à avoir modifié) ne vérifie pas et ne publie pas.
alter table content.orientation_resources
  add column missions        jsonb check (missions is null or content.is_i18n_label(missions)),
  add column email           text check (email is null or (email ~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' and length(email) <= 200)),
  add column postal_address  text check (postal_address is null or length(postal_address) between 5 and 300),
  add column last_edited_by  uuid references private.users(id) on delete restrict,
  add column submitted_at    timestamptz,
  add column submitted_by    uuid references private.users(id) on delete restrict,
  add column published_at    timestamptz,
  add column published_by    uuid references private.users(id) on delete restrict,
  add column suspended_at    timestamptz,
  add column suspended_by    uuid references private.users(id) on delete restrict,
  add column suspension_reason text check (suspension_reason is null or length(suspension_reason) between 5 and 1000);
alter table content.orientation_resources
  add constraint orientation_resources_published_ck check (published_at is null or (status = 'verified' and published_by is not null)),
  add constraint orientation_resources_suspended_ck check ((suspended_at is null) = (suspended_by is null) and (suspended_at is null) = (suspension_reason is null)),
  add constraint orientation_resources_submitted_ck check ((submitted_at is null) = (submitted_by is null)),
  add constraint orientation_resources_verified_submitted_ck check (status <> 'verified' or submitted_at is not null);

-- Historique détaillé (ajout seul) : chaque étape, avec l'ancienne valeur des champs modifiés.
create table private.orientation_resource_history (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  resource_id uuid not null,   -- sans clé étrangère : écrit avant la ligne (déclencheur « before »)
  kind        text not null check (kind in ('created', 'edited', 'submitted', 'verified', 'unverified', 'published', 'suspended', 'resumed', 'withdrawn')),
  actor_id    uuid not null,
  note        text check (note is null or length(note) <= 1000),
  changes     jsonb   -- anciennes valeurs des champs modifiés (« edited ») ; jamais de donnée de compte
);
create index orientation_resource_history_ix on private.orientation_resource_history(resource_id, at, id);
create trigger orientation_resource_history_append_only before update or delete on private.orientation_resource_history
  for each row execute function private.append_only();
create trigger orientation_resource_history_no_truncate before truncate on private.orientation_resource_history
  for each statement execute function private.append_only();

create or replace function content.orientation_resources_guard() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
  juris uuid[];
  changed jsonb := '{}'::jsonb;
  ops int := 0;
  note text := nullif(current_setting('lc.note', true), '');
  can_edit boolean; can_validate boolean; can_publish boolean;
begin
  if tg_op = 'DELETE' then
    raise exception 'Organisme jamais supprimé : le retirer' using errcode = 'insufficient_privilege';
  end if;
  if actor is null then
    raise exception 'Modification refusée : personne non identifiée (lc.actor)' using errcode = 'insufficient_privilege';
  end if;
  if new.jurisdiction_id is not null
     and (select country_id from content.jurisdictions where id = new.jurisdiction_id) is distinct from new.country_id then
    raise exception 'Territoire d''un autre pays que l''organisme' using errcode = 'check_violation';
  end if;
  juris := case when new.jurisdiction_id is null then '{}'::uuid[] else array[new.jurisdiction_id] end;
  can_edit := private.actor_can(actor, 'sources.manage', new.country_id, juris);
  can_validate := private.actor_can(actor, 'content.validate', new.country_id, juris);
  can_publish := private.actor_can(actor, 'content.publish', new.country_id, juris);

  -- ---------------------------------------------------------- Création : un brouillon, au nom de la personne qui saisit
  if tg_op = 'INSERT' then
    if not can_edit then
      raise exception 'Saisie refusée : permission sources.manage requise pour ce pays' using errcode = 'insufficient_privilege';
    end if;
    if new.status <> 'candidate' or new.created_by is distinct from actor or new.verified_by is not null or new.verified_at is not null
       or new.submitted_at is not null or new.published_at is not null or new.suspended_at is not null then
      raise exception 'Un organisme naît brouillon, au nom de la personne qui le saisit' using errcode = 'check_violation';
    end if;
    new.last_edited_by := actor;
    insert into private.orientation_resource_history (resource_id, kind, actor_id) values (new.id, 'created', actor);
    return new;
  end if;

  if old.status = 'withdrawn' then
    raise exception 'Organisme retiré : en saisir un nouveau' using errcode = 'check_violation';
  end if;
  if (new.country_id, new.created_by, new.created_at) is distinct from (old.country_id, old.created_by, old.created_at)
     or new.last_edited_by is distinct from old.last_edited_by then
    raise exception 'Pays, auteur et dernier rédacteur ne se modifient pas directement' using errcode = 'check_violation';
  end if;

  -- Champs de contenu modifiés (anciennes valeurs conservées dans l'historique).
  if new.jurisdiction_id is distinct from old.jurisdiction_id then changed := changed || jsonb_build_object('jurisdiction_id', old.jurisdiction_id); end if;
  if new.kind is distinct from old.kind then changed := changed || jsonb_build_object('kind', old.kind); end if;
  if new.domains is distinct from old.domains then changed := changed || jsonb_build_object('domains', old.domains); end if;
  if new.names is distinct from old.names then changed := changed || jsonb_build_object('names', old.names); end if;
  if new.description is distinct from old.description then changed := changed || jsonb_build_object('description', old.description); end if;
  if new.missions is distinct from old.missions then changed := changed || jsonb_build_object('missions', old.missions); end if;
  if new.official_url is distinct from old.official_url then changed := changed || jsonb_build_object('official_url', old.official_url); end if;
  if new.phone is distinct from old.phone then changed := changed || jsonb_build_object('phone', old.phone); end if;
  if new.email is distinct from old.email then changed := changed || jsonb_build_object('email', old.email); end if;
  if new.postal_address is distinct from old.postal_address then changed := changed || jsonb_build_object('postal_address', old.postal_address); end if;
  if new.languages is distinct from old.languages then changed := changed || jsonb_build_object('languages', old.languages); end if;
  if new.cost is distinct from old.cost then changed := changed || jsonb_build_object('cost', old.cost); end if;

  -- Une seule étape à la fois.
  ops := (changed <> '{}'::jsonb)::int
       + (new.status = 'withdrawn')::int
       + (old.submitted_at is null and new.submitted_at is not null)::int
       + (old.status <> 'verified' and new.status = 'verified')::int
       + (old.status = 'verified' and new.status = 'candidate' and changed = '{}'::jsonb)::int
       + (old.published_at is null and new.published_at is not null)::int
       + (old.suspended_at is null and new.suspended_at is not null)::int
       + (old.suspended_at is not null and new.suspended_at is null and new.status <> 'withdrawn' and changed = '{}'::jsonb)::int;
  if ops > 1 then
    raise exception 'Une seule étape à la fois (modifier, soumettre, vérifier, publier, suspendre, reprendre ou retirer)' using errcode = 'check_violation';
  end if;

  -- ---------------------------------------------------------- Retrait (définitif, motif obligatoire)
  if new.status = 'withdrawn' then
    if changed <> '{}'::jsonb then
      raise exception 'Retirer un organisme ne modifie pas son contenu' using errcode = 'check_violation';
    end if;
    if not (can_validate or can_publish or can_edit) then
      raise exception 'Retrait refusé : permission requise pour ce pays' using errcode = 'insufficient_privilege';
    end if;
    if note is null or length(note) < 5 then
      raise exception 'Retrait : motif obligatoire (5 caractères au moins)' using errcode = 'check_violation';
    end if;
    insert into private.orientation_resource_history (resource_id, kind, actor_id, note) values (new.id, 'withdrawn', actor, note);
    return new;
  end if;

  -- ---------------------------------------------------------- Modification : retour au brouillon, tout est à revérifier
  if changed <> '{}'::jsonb then
    if not can_edit then
      raise exception 'Modification refusée : permission sources.manage requise' using errcode = 'insufficient_privilege';
    end if;
    new.status := 'candidate';
    new.verified_by := null; new.verified_at := null; new.evidence_url := null; new.review_due_at := null;
    new.submitted_at := null; new.submitted_by := null;
    new.published_at := null; new.published_by := null;
    new.suspended_at := null; new.suspended_by := null; new.suspension_reason := null;
    new.last_edited_by := actor;
    insert into private.orientation_resource_history (resource_id, kind, actor_id, changes) values (new.id, 'edited', actor, changed);
    return new;
  end if;

  -- ---------------------------------------------------------- Soumission à vérification
  if old.submitted_at is null and new.submitted_at is not null then
    if not can_edit then
      raise exception 'Soumission refusée : permission sources.manage requise' using errcode = 'insufficient_privilege';
    end if;
    if new.missions is null or not (new.missions ? 'fr') then
      raise exception 'Soumission refusée : décrire les missions de l''organisme (en français au moins)' using errcode = 'check_violation';
    end if;
    new.submitted_at := now(); new.submitted_by := actor;
    insert into private.orientation_resource_history (resource_id, kind, actor_id) values (new.id, 'submitted', actor);
    return new;
  end if;

  -- ---------------------------------------------------------- Vérification par une seconde personne
  if old.status <> 'verified' and new.status = 'verified' then
    if new.submitted_at is null then
      raise exception 'Vérification refusée : l''organisme est encore un brouillon (le soumettre d''abord)' using errcode = 'check_violation';
    end if;
    if not can_validate then
      raise exception 'Vérification refusée : permission content.validate requise pour ce pays' using errcode = 'insufficient_privilege';
    end if;
    if actor in (new.created_by, new.last_edited_by, new.submitted_by) then
      raise exception 'Quatre yeux : la personne qui a saisi, modifié ou soumis l''organisme ne peut pas le vérifier' using errcode = 'insufficient_privilege';
    end if;
    if new.review_due_at is null or new.review_due_at <= current_date then
      raise exception 'Date de révision future obligatoire' using errcode = 'check_violation';
    end if;
    new.verified_by := actor;
    new.verified_at := now();
    insert into private.orientation_resource_history (resource_id, kind, actor_id, note) values (new.id, 'verified', actor, left(new.evidence_url, 1000));
    return new;
  end if;

  -- ---------------------------------------------------------- Vérification retirée (sans modification du contenu)
  if old.status = 'verified' and new.status = 'candidate' then
    if not can_validate then
      raise exception 'Permission content.validate requise' using errcode = 'insufficient_privilege';
    end if;
    new.verified_by := null; new.verified_at := null; new.evidence_url := null; new.review_due_at := null;
    new.published_at := null; new.published_by := null;
    new.suspended_at := null; new.suspended_by := null; new.suspension_reason := null;
    insert into private.orientation_resource_history (resource_id, kind, actor_id, note) values (new.id, 'unverified', actor, note);
    return new;
  end if;

  -- ---------------------------------------------------------- Publication (responsable de publication, jamais l'auteur)
  if old.published_at is null and new.published_at is not null then
    if new.status <> 'verified' or new.suspended_at is not null or new.review_due_at <= current_date then
      raise exception 'Publication refusée : seul un organisme vérifié, non suspendu et à jour peut être publié' using errcode = 'check_violation';
    end if;
    if not can_publish then
      raise exception 'Publication refusée : permission content.publish requise pour ce pays' using errcode = 'insufficient_privilege';
    end if;
    if actor in (new.created_by, new.last_edited_by) then
      raise exception 'Quatre yeux : la personne qui a saisi ou modifié l''organisme ne peut pas le publier' using errcode = 'insufficient_privilege';
    end if;
    new.published_at := now(); new.published_by := actor;
    insert into private.orientation_resource_history (resource_id, kind, actor_id) values (new.id, 'published', actor);
    return new;
  end if;

  -- ---------------------------------------------------------- Suspension (masqué aussitôt) et reprise
  if old.suspended_at is null and new.suspended_at is not null then
    if not (can_validate or can_publish) then
      raise exception 'Suspension refusée : permission content.validate ou content.publish requise' using errcode = 'insufficient_privilege';
    end if;
    new.suspended_at := now(); new.suspended_by := actor;
    insert into private.orientation_resource_history (resource_id, kind, actor_id, note) values (new.id, 'suspended', actor, new.suspension_reason);
    return new;
  end if;
  if old.suspended_at is not null and new.suspended_at is null then
    if not can_publish then
      raise exception 'Reprise refusée : permission content.publish requise' using errcode = 'insufficient_privilege';
    end if;
    if new.status <> 'verified' or new.review_due_at <= current_date then
      raise exception 'Reprise refusée : vérification absente ou date de révision dépassée (revérifier d''abord)' using errcode = 'check_violation';
    end if;
    new.suspension_reason := null; new.suspended_by := null;
    insert into private.orientation_resource_history (resource_id, kind, actor_id, note) values (new.id, 'resumed', actor, note);
    return new;
  end if;

  -- Rien d'autre : les champs de contrôle ne se modifient que par l'étape correspondante.
  if (new.status, new.verified_by, new.verified_at, new.evidence_url, new.review_due_at, new.submitted_at, new.submitted_by,
      new.published_at, new.published_by, new.suspended_at, new.suspended_by, new.suspension_reason)
     is distinct from
     (old.status, old.verified_by, old.verified_at, old.evidence_url, old.review_due_at, old.submitted_at, old.submitted_by,
      old.published_at, old.published_by, old.suspended_at, old.suspended_by, old.suspension_reason) then
    raise exception 'Les champs de contrôle ne se modifient que par l''étape correspondante' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- Vue publique : uniquement les organismes PUBLIÉS (vérifiés par une seconde personne, publiés, non suspendus, à jour).
-- Colonnes de 0014 inchangées ; ajoutées à la fin : missions, e-mail et adresse de l'ORGANISME.
create or replace view content.v_orientation_resources as
select r.id, co.iso2 as country, j.code as jurisdiction, r.kind, r.domains, r.names, r.description, r.official_url, r.phone,
       r.languages, r.cost, r.verified_at::date as verified_on, r.review_due_at, r.missions, r.email, r.postal_address
from content.orientation_resources r
join content.countries co on co.id = r.country_id
left join content.jurisdictions j on j.id = r.jurisdiction_id
where r.status = 'verified' and r.published_at is not null and r.suspended_at is null
  and r.review_due_at > current_date and co.status = 'active';

-- ================================================================ 2. Règles : dates juridiques distinctes
-- valid_from = entrée en vigueur · abrogated_on = abrogation · valid_to = fin d'application (peut suivre l'abrogation
-- quand une disposition transitoire maintient l'ancienne règle) · date de publication = celle de la version de source.
alter table content.knowledge_statements
  add column abrogated_on       date,
  add column is_transitional    boolean not null default false,
  add column transitional_note  text not null default '' check (length(transitional_note) <= 1000);
alter table content.knowledge_statements
  add constraint knowledge_statements_abrogation_ck check (abrogated_on is null or valid_from is null or abrogated_on > valid_from),
  add constraint knowledge_statements_transitional_ck check (not is_transitional or length(transitional_note) >= 5);

-- ================================================================ 3. Signalements sur une règle (information manquante, contradiction…)
create table private.knowledge_flags (
  id           uuid primary key default gen_random_uuid(),
  version_id   uuid not null references content.legal_content_versions(id) on delete restrict,
  statement_id uuid references content.knowledge_statements(id) on delete restrict,
  kind         text not null check (kind in ('missing_information', 'contradiction', 'source_doubt', 'other')),
  details      text not null check (length(details) between 5 and 2000),
  blocking     boolean not null default true,
  raised_by    uuid not null references private.users(id) on delete restrict,
  raised_at    timestamptz not null default now(),
  resolved_by  uuid references private.users(id) on delete restrict,
  resolved_at  timestamptz,
  resolution   text check (resolution is null or length(resolution) between 5 and 2000),
  constraint knowledge_flags_resolution_ck check ((resolved_at is null) = (resolved_by is null) and (resolved_at is null) = (resolution is null))
);
create index knowledge_flags_open_ix on private.knowledge_flags(version_id) where resolved_at is null;

create or replace function private.knowledge_flags_guard() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
  cid uuid;
begin
  if tg_op = 'DELETE' then
    raise exception 'Un signalement ne se supprime pas : il se résout' using errcode = 'insufficient_privilege';
  end if;
  select content_id into cid from content.legal_content_versions where id = new.version_id;
  if tg_op = 'INSERT' then
    if new.raised_by is distinct from actor or new.resolved_at is not null then
      raise exception 'Signalement enregistré au nom de la personne connectée, et ouvert' using errcode = 'insufficient_privilege';
    end if;
    if not (private.actor_can_content(actor, 'content.flag', cid) or private.actor_can_content(actor, 'content.edit', cid)
            or private.actor_can_content(actor, 'content.review', cid)) then
      raise exception 'Signalement refusé : permission requise pour cette fiche' using errcode = 'insufficient_privilege';
    end if;
    if new.statement_id is not null and (select version_id from content.knowledge_statements where id = new.statement_id) is distinct from new.version_id then
      raise exception 'La règle signalée n''appartient pas à cette version' using errcode = 'check_violation';
    end if;
    insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
    values (cid, new.version_id, 'edited', actor, left('signalement · ' || new.kind || ' · ' || new.details, 200));
    return new;
  end if;
  if old.resolved_at is not null
     or (new.version_id, new.statement_id, new.kind, new.details, new.blocking, new.raised_by, new.raised_at)
        is distinct from (old.version_id, old.statement_id, old.kind, old.details, old.blocking, old.raised_by, old.raised_at)
     or new.resolved_at is null or new.resolved_by is distinct from actor then
    raise exception 'Signalement : seule sa résolution peut être enregistrée, une fois' using errcode = 'check_violation';
  end if;
  if not (private.actor_can_content(actor, 'content.review', cid) or private.actor_can_content(actor, 'content.validate', cid)) then
    raise exception 'Résolution refusée : permission de relecture ou de validation requise' using errcode = 'insufficient_privilege';
  end if;
  insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
  values (cid, new.version_id, 'edited', actor, left('signalement résolu · ' || new.kind || ' · ' || new.resolution, 200));
  return new;
end $$;
create trigger knowledge_flags_guard before insert or update or delete on private.knowledge_flags
  for each row execute function private.knowledge_flags_guard();
create trigger knowledge_flags_no_truncate before truncate on private.knowledge_flags
  for each statement execute function private.append_only();

-- ================================================================ 4. Validation et publication des fiches
-- (a) un signalement bloquant ouvert empêche la validation et la publication ;
-- (b) l'auteur d'une version ne la publie jamais lui-même (le responsable de publication est une autre personne).
create or replace function content.version_publication_guard() returns trigger language plpgsql as $$
begin
  if new.status = old.status then
    return new;
  end if;
  if new.status::text in ('validated', 'published')
     and exists (select 1 from private.knowledge_flags f where f.version_id = new.id and f.resolved_at is null and f.blocking) then
    raise exception 'Signalement bloquant ouvert sur une règle de cette version (information manquante ou contradiction) : le résoudre d''abord'
      using errcode = 'check_violation';
  end if;
  if new.status::text = 'published' and new.author_id is not null and content.current_actor() = new.author_id then
    raise exception 'Quatre yeux : l''auteur d''une version ne la publie pas lui-même' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger legal_content_versions_publication_ck before update of status on content.legal_content_versions
  for each row execute function content.version_publication_guard();

-- ================================================================ 5. Droits du rôle de lecture
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'loi_claire_content_reader') then
    execute 'revoke all on private.orientation_resource_history, private.knowledge_flags from loi_claire_content_reader';
    execute 'grant select on content.v_orientation_resources to loi_claire_content_reader';
  end if;
end $$;
