-- 0018 · Dispositif juridique et éditorial (prompt 3/5). Migration ADDITIVE : aucune table, colonne, contrainte ni
-- donnée supprimée ; deux fonctions existantes remplacées (empreinte, fiabilité), toujours plus strictes.
-- Retour arrière : migrations/rollback/0018_dispositif_juridique.down.sql.
--
--  1. Sources : autorité émettrice, date de l'acte, identifiant officiel ; TEXTE EXACT par article, avec vigueur,
--     abrogation et dispositions transitoires ; article applicable à une date donnée.
--  2. Modifications législatives : registre, confirmation à quatre yeux, fiches touchées signalées automatiquement.
--  3. Indépendance : toute personne qui a CONTRIBUÉ à une version (pas seulement son auteur) ne peut ni la relire,
--     ni la valider, ni la publier. Exigences renforcées activables par la direction (relecteur ≠ validateur ≠ publieur).
--  4. Observations suivies (observation → réponse de l'auteur → clôture par un juriste) et réserves de validation.
--  5. Dossier de validation figé : identité, qualité, langues, version, sources et articles examinés, observations.
--  6. Traductions : même structure que l'original et validateur compétent dans les deux langues.
--  7. Suspension immédiate d'une fiche publiée, réversible, motivée.
--  8. Titres protégés (avocat, notaire, huissier de justice) : vérifiés sur registre officiel seulement.

-- ================================================================ 1. Sources
alter table content.legal_sources
  add column issuing_authority   text not null default '' check (length(issuing_authority) <= 200),
  add column act_date            date,
  add column official_identifier text not null default '' check (length(official_identifier) <= 200);

create or replace function content.normalize_legal_text(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(translate(coalesce(t, ''), '’‘' || chr(160) || chr(8239), '''''  '), '\s+', ' ', 'g'))
$$;
-- « VI.47 » est-il cité dans « art. VI.47, § 1er » ? (37 ne correspond pas à 37/2 ; 3.10 pas à 3.101)
create or replace function content.pinpoint_matches(p_pinpoint text, p_article text) returns boolean language sql immutable as $$
  select btrim(p_article) = '' or p_pinpoint ~* ('(^|[^0-9a-z./:])'
    || regexp_replace(btrim(p_article), '([^[:alnum:] ])', '\\\1', 'g') || '($|[^0-9a-z/])')
$$;

create table content.legal_source_provisions (
  id                uuid primary key default gen_random_uuid(),
  source_version_id uuid not null references content.legal_source_versions(id) on delete restrict,
  source_id         uuid not null references content.legal_sources(id) on delete restrict,   -- posé par la base
  article           text not null check (length(btrim(article)) between 1 and 60),            -- ex. « VI.47 », « 37/2 »
  heading           text not null default '' check (length(heading) <= 300),
  body              text not null check (length(btrim(body)) between 10 and 50000),           -- texte officiel recopié
  body_sha256       text not null default '',
  in_force_from     date not null,
  in_force_to       date,
  repealed_on       date,
  repealed_by       text not null default '' check (length(repealed_by) <= 300),
  transitional_note text not null default '' check (length(transitional_note) <= 4000),
  created_by        uuid not null references private.users(id) on delete restrict,
  created_at        timestamptz not null default now(),
  verified_by       uuid references private.users(id) on delete restrict,
  verified_at       timestamptz,
  check (in_force_to is null or in_force_to > in_force_from),
  check (repealed_on is null or repealed_on >= in_force_from),
  check ((verified_by is null) = (verified_at is null)),
  constraint provisions_four_eyes_ck check (verified_by is null or verified_by <> created_by),
  -- Un même article n'a jamais deux textes en vigueur le même jour.
  constraint provisions_no_overlap exclude using gist
    (source_id with =, article with =, daterange(in_force_from, in_force_to, '[)') with &&)
);
create index legal_source_provisions_version_ix on content.legal_source_provisions(source_version_id);

create or replace function private.source_juris(p_source uuid) returns uuid[] language sql stable as $$
  select case when jurisdiction_id is null then '{}'::uuid[] else array[jurisdiction_id] end from content.legal_sources where id = p_source
$$;

create or replace function content.provisions_guard() returns trigger language plpgsql as $$
declare actor uuid := content.current_actor(); cid uuid; juris uuid[];
begin
  if tg_op = 'DELETE' then
    raise exception 'Un article enregistré ne se supprime pas : clore sa période de vigueur' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'INSERT' then
    select source_id into new.source_id from content.legal_source_versions where id = new.source_version_id;
  end if;
  select country_id into cid from content.legal_sources where id = new.source_id;
  juris := private.source_juris(new.source_id);
  if tg_op = 'INSERT' then
    if new.created_by is distinct from actor or not private.actor_can(actor, 'sources.manage', cid, juris) then
      raise exception 'Saisie d''un article refusée : permission sources.manage requise, au nom de la personne connectée' using errcode = 'insufficient_privilege';
    end if;
    if new.verified_by is not null then
      raise exception 'Un article saisi n''est pas encore vérifié' using errcode = 'check_violation';
    end if;
    new.article := btrim(new.article);
    new.body_sha256 := encode(sha256(convert_to(new.body, 'UTF8')), 'hex');
    return new;
  end if;
  if (new.id, new.source_version_id, new.source_id, new.article, new.heading, new.body, new.body_sha256, new.in_force_from, new.created_by, new.created_at)
     is distinct from (old.id, old.source_version_id, old.source_id, old.article, old.heading, old.body, old.body_sha256, old.in_force_from, old.created_by, old.created_at) then
    raise exception 'Le texte d''un article est immuable : en enregistrer un nouveau' using errcode = 'check_violation';
  end if;
  if old.verified_by is distinct from new.verified_by or old.verified_at is distinct from new.verified_at then
    if old.verified_by is not null then
      raise exception 'Article déjà vérifié' using errcode = 'check_violation';
    end if;
    if actor is null or not (private.actor_can(actor, 'content.review', cid, juris) or private.actor_can(actor, 'content.validate', cid, juris)) then
      raise exception 'Vérification refusée : permission de relecture ou de validation requise' using errcode = 'insufficient_privilege';
    end if;
    if actor = old.created_by then
      raise exception 'Quatre yeux : la personne qui a saisi l''article ne peut pas le vérifier' using errcode = 'check_violation';
    end if;
    new.verified_by := actor; new.verified_at := now();
  end if;
  if (new.in_force_to, new.repealed_on, new.repealed_by, new.transitional_note)
     is distinct from (old.in_force_to, old.repealed_on, old.repealed_by, old.transitional_note) then
    if not coalesce(private.actor_can(actor, 'sources.manage', cid, juris), false) then
      raise exception 'Clôture refusée : permission sources.manage requise' using errcode = 'insufficient_privilege';
    end if;
    if old.in_force_to is not null or old.repealed_on is not null then
      raise exception 'Période de vigueur déjà close : elle ne se réécrit pas' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger legal_source_provisions_guard before insert or update or delete on content.legal_source_provisions
  for each row execute function content.provisions_guard();

-- Texte d'un article applicable à une date donnée (0 ou 1 ligne, garanti par la contrainte de non-recouvrement).
create or replace function content.provision_at(p_source uuid, p_article text, p_on date)
returns setof content.legal_source_provisions language sql stable as $$
  select * from content.legal_source_provisions
   where source_id = p_source and article = btrim(p_article)
     and in_force_from <= p_on and (in_force_to is null or in_force_to > p_on)
$$;

-- ================================================================ 2. Modifications législatives
create table content.legal_amendments (
  id                uuid primary key default gen_random_uuid(),
  country_id        uuid not null references content.countries(id) on delete restrict,
  kind              text not null check (kind in ('amendment', 'replacement', 'repeal', 'annulment', 'erratum')),
  title             text not null check (length(btrim(title)) between 5 and 500),
  reference         text not null default '' check (length(reference) <= 300),
  url               text check (url is null or url ~ '^https://'),
  evidence          text not null check (evidence in ('official_text', 'official_information', 'secondary')),
  published_on      date,
  effective_on      date,
  transitional_note text not null default '' check (length(transitional_note) <= 4000),
  created_by        uuid not null references private.users(id) on delete restrict,
  created_at        timestamptz not null default now(),
  confirmed_by      uuid references private.users(id) on delete restrict,
  confirmed_at      timestamptz,
  withdrawn_at      timestamptz,
  withdrawn_by      uuid references private.users(id) on delete restrict,
  withdrawal_reason text check (withdrawal_reason is null or length(btrim(withdrawal_reason)) >= 5),
  check ((confirmed_by is null) = (confirmed_at is null)),
  check (confirmed_by is null or confirmed_by <> created_by),
  check ((withdrawn_at is null) = (withdrawn_by is null) and (withdrawn_at is null) = (withdrawal_reason is null)),
  -- Confirmer = avoir lu le texte officiel et connaître son entrée en vigueur. Une source secondaire ne suffit jamais.
  constraint amendments_confirmed_ck check (confirmed_by is null
    or (evidence = 'official_text' and url is not null and published_on is not null and effective_on is not null))
);
create table content.legal_amendment_targets (
  amendment_id uuid not null references content.legal_amendments(id) on delete restrict,
  source_id    uuid not null references content.legal_sources(id) on delete restrict,
  article      text not null default '' check (length(article) <= 60),   -- vide = tout le texte
  primary key (amendment_id, source_id, article)
);
-- Examen de l'effet d'une modification sur une version précise (ajout seul).
create table private.amendment_reviews (
  id           uuid primary key default gen_random_uuid(),
  amendment_id uuid not null references content.legal_amendments(id) on delete restrict,
  version_id   uuid not null references content.legal_content_versions(id) on delete restrict,
  outcome      text not null check (outcome in ('no_impact', 'needs_revision')),
  comment      text not null check (length(btrim(comment)) between 5 and 2000),
  reviewed_by  uuid not null references private.users(id) on delete restrict,
  created_at   timestamptz not null default now()
);
create index amendment_reviews_ix on private.amendment_reviews(amendment_id, version_id, created_at);
create trigger amendment_reviews_append_only before update or delete on private.amendment_reviews
  for each row execute function private.append_only();

create or replace function content.amendments_guard() returns trigger language plpgsql as $$
declare actor uuid := content.current_actor();
begin
  if tg_op = 'DELETE' then
    raise exception 'Une modification législative ne se supprime pas : la retirer avec un motif' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'INSERT' then
    if new.created_by is distinct from actor or not private.actor_can(actor, 'sources.manage', new.country_id, '{}') then
      raise exception 'Enregistrement refusé : permission sources.manage requise pour ce pays' using errcode = 'insufficient_privilege';
    end if;
    if new.confirmed_by is not null or new.withdrawn_at is not null then
      raise exception 'Une modification naît « à confirmer »' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if old.withdrawn_at is not null then
    raise exception 'Modification retirée : en enregistrer une nouvelle' using errcode = 'check_violation';
  end if;
  if (new.id, new.country_id, new.created_by, new.created_at) is distinct from (old.id, old.country_id, old.created_by, old.created_at) then
    raise exception 'Identité non modifiable' using errcode = 'check_violation';
  end if;
  if old.confirmed_by is not null and (new.kind, new.title, new.reference, new.url, new.evidence, new.published_on, new.effective_on,
       new.transitional_note, new.confirmed_by, new.confirmed_at)
     is distinct from (old.kind, old.title, old.reference, old.url, old.evidence, old.published_on, old.effective_on,
       old.transitional_note, old.confirmed_by, old.confirmed_at) then
    raise exception 'Modification confirmée : elle ne se réécrit plus' using errcode = 'check_violation';
  end if;
  if old.confirmed_by is null and new.confirmed_by is not null then
    if new.confirmed_by is distinct from actor or not (private.actor_can(actor, 'content.review', new.country_id, '{}')
         or private.actor_can(actor, 'content.validate', new.country_id, '{}')) then
      raise exception 'Confirmation refusée : permission de relecture ou de validation requise' using errcode = 'insufficient_privilege';
    end if;
    if (new.kind, new.title, new.reference, new.url, new.evidence, new.published_on, new.effective_on, new.transitional_note)
       is distinct from (old.kind, old.title, old.reference, old.url, old.evidence, old.published_on, old.effective_on, old.transitional_note) then
      raise exception 'Confirmer ne modifie pas la fiche de la modification' using errcode = 'check_violation';
    end if;
    new.confirmed_at := now();
  elsif new.withdrawn_at is not null then
    if new.withdrawn_by is distinct from actor or not (private.actor_can(actor, 'content.validate', new.country_id, '{}')
         or (old.confirmed_by is null and private.actor_can(actor, 'sources.manage', new.country_id, '{}'))) then
      raise exception 'Retrait refusé : permission requise' using errcode = 'insufficient_privilege';
    end if;
    new.withdrawn_at := now();
  elsif old.confirmed_by is not null then
    raise exception 'Modification confirmée : elle ne se réécrit plus' using errcode = 'check_violation';
  elsif not private.actor_can(actor, 'sources.manage', new.country_id, '{}') then
    raise exception 'Modification refusée : permission sources.manage requise' using errcode = 'insufficient_privilege';
  else
    new.created_by := actor;   -- la dernière personne qui a écrit ne confirme pas
  end if;
  return new;
end $$;
create trigger legal_amendments_guard before insert or update or delete on content.legal_amendments
  for each row execute function content.amendments_guard();

create or replace function content.amendment_targets_guard() returns trigger language plpgsql as $$
declare a record;
begin
  if tg_op <> 'INSERT' then
    raise exception 'Les textes visés ne se modifient pas : retirer la modification et la ressaisir' using errcode = 'insufficient_privilege';
  end if;
  select * into a from content.legal_amendments where id = new.amendment_id;
  if a.confirmed_by is not null or a.withdrawn_at is not null then
    raise exception 'Modification déjà confirmée ou retirée' using errcode = 'check_violation';
  end if;
  if content.current_actor() is distinct from a.created_by then
    raise exception 'Seule la personne qui saisit la modification désigne les textes visés' using errcode = 'insufficient_privilege';
  end if;
  if (select country_id from content.legal_sources where id = new.source_id) is distinct from a.country_id then
    raise exception 'Source d''un autre pays : les droits de deux pays ne se mélangent jamais' using errcode = 'check_violation';
  end if;
  new.article := btrim(new.article);
  return new;
end $$;
create trigger legal_amendment_targets_guard before insert or update or delete on content.legal_amendment_targets
  for each row execute function content.amendment_targets_guard();

create or replace function private.amendment_review_check() returns trigger language plpgsql as $$
declare cid uuid;
begin
  select content_id into cid from content.legal_content_versions where id = new.version_id;
  if new.reviewed_by is distinct from content.current_actor() or not coalesce(
       private.actor_can_content(new.reviewed_by, 'content.review', cid) or private.actor_can_content(new.reviewed_by, 'content.validate', cid), false) then
    raise exception 'Examen refusé : permission de relecture ou de validation requise' using errcode = 'insufficient_privilege';
  end if;
  new.created_at := clock_timestamp();
  return new;
end $$;
create trigger amendment_reviews_check before insert on private.amendment_reviews
  for each row execute function private.amendment_review_check();

-- Versions vivantes touchées : elles citent le texte (et l'article) visé, dans un état antérieur à la modification.
create or replace view private.v_amendment_impacts as
select distinct a.id as amendment_id, v.content_id, v.id as version_id, t.source_id, a.effective_on, a.confirmed_at,
       (select r.outcome from private.amendment_reviews r where r.amendment_id = a.id and r.version_id = v.id
         order by r.created_at desc, r.id desc limit 1) as outcome
from content.legal_amendments a
join content.legal_amendment_targets t on t.amendment_id = a.id
join content.legal_source_versions sv on sv.source_id = t.source_id
join content.legal_content_version_sources vs on vs.source_version_id = sv.id and content.pinpoint_matches(vs.pinpoint, t.article)
join content.legal_content_versions v on v.id = vs.version_id
where a.withdrawn_at is null and v.status::text in ('source_check', 'in_review', 'validated', 'published')
  and (a.effective_on is null or sv.in_force_from < a.effective_on);

-- Signalement automatique. Confirmée ET en vigueur : alerte bloquante (la fiche n'est plus montrée tant qu'un juriste
-- ne l'a pas examinée). Sinon (annoncée, à confirmer, future) : alerte d'information, jamais bloquante.
create or replace function private.refresh_amendment_alerts(p_today date default current_date) returns integer language plpgsql as $$
declare n integer;
begin
  insert into private.editorial_alerts (content_id, version_id, source_id, kind, blocking, details)
  select distinct on (i.version_id, i.source_id, x.live) i.content_id, i.version_id, i.source_id,
         case when x.live then 'source_obsolete' else 'legal_change_reported' end, x.live,
         left(case when x.live then 'Texte modifié depuis le ' || to_char(i.effective_on, 'YYYY-MM-DD') || ' : '
                   when i.confirmed_at is null then 'Modification signalée, à confirmer : '
                   else 'Modification à venir le ' || to_char(i.effective_on, 'YYYY-MM-DD') || ' : ' end || a.title, 2000)
    from private.v_amendment_impacts i
    join content.legal_amendments a on a.id = i.amendment_id
    cross join lateral (select i.confirmed_at is not null and i.effective_on <= p_today as live) x
   where i.outcome is distinct from 'no_impact'
   order by i.version_id, i.source_id, x.live, i.effective_on
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- ================================================================ 3. Indépendance des personnes
create or replace function private.version_contributors(p_version uuid) returns uuid[] language sql stable as $$
  select coalesce(array_agg(distinct e.actor_id), '{}') from private.editorial_events e
   where e.version_id = p_version and e.actor_id is not null
     and (e.kind in ('created', 'citation_added', 'citation_removed')
          or (e.kind = 'edited' and coalesce(e.note, '') not like 'signalement%' and coalesce(e.note, '') not like 'observation%'))
$$;

-- Exigences décidées par la direction (ajout seul : la dernière décision vaut).
create table private.editorial_policies (
  id         uuid primary key default gen_random_uuid(),
  key        text not null check (key in ('distinct_reviewer_validator', 'distinct_publisher')),
  enabled    boolean not null,
  reason     text not null check (length(btrim(reason)) between 5 and 2000),
  decided_by uuid not null references private.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index editorial_policies_ix on private.editorial_policies(key, created_at desc);
create trigger editorial_policies_append_only before update or delete on private.editorial_policies
  for each row execute function private.append_only();
create or replace function private.editorial_policies_check() returns trigger language plpgsql as $$
begin
  if new.decided_by is distinct from content.current_actor()
     or not exists (select 1 from private.effective_grants g where g.user_id = new.decided_by and g.permission_key = 'countries.activate' and g.scope = 'global') then
    raise exception 'Décision réservée à la direction (administration globale)' using errcode = 'insufficient_privilege';
  end if;
  new.created_at := clock_timestamp();
  return new;
end $$;
create trigger editorial_policies_check before insert on private.editorial_policies
  for each row execute function private.editorial_policies_check();
create or replace function private.policy_enabled(p_key text) returns boolean language sql stable as $$
  select coalesce((select enabled from private.editorial_policies where key = p_key order by created_at desc, id desc limit 1), false)
$$;

-- ================================================================ 4. Observations et réserves
create table private.editorial_observations (
  id            uuid primary key default gen_random_uuid(),
  version_id    uuid not null references content.legal_content_versions(id) on delete restrict,
  statement_id  uuid references content.knowledge_statements(id) on delete set null,
  section       text not null check (section in ('title', 'summary', 'legal_issue', 'situation', 'rule', 'conditions', 'exceptions', 'rights_obligations',
                  'procedure', 'deadlines', 'documents_needed', 'competent_bodies', 'regional_variants', 'sources', 'translation')),
  severity      text not null check (severity in ('blocking', 'major', 'minor')),
  body          text not null check (length(btrim(body)) between 5 and 5000),
  suggestion    text not null default '' check (length(suggestion) <= 5000),
  raised_by     uuid not null references private.users(id) on delete restrict,
  raised_at     timestamptz not null default now(),
  response_kind text check (response_kind in ('corrected', 'declined')),
  response      text check (response is null or length(btrim(response)) between 5 and 5000),
  responded_by  uuid references private.users(id) on delete restrict,
  responded_at  timestamptz,
  resolved_by   uuid references private.users(id) on delete restrict,
  resolved_at   timestamptz,
  resolution    text check (resolution is null or length(btrim(resolution)) between 5 and 5000),
  check ((response_kind is null) = (response is null) and (response is null) = (responded_by is null) and (response is null) = (responded_at is null)),
  check ((resolved_at is null) = (resolved_by is null) and (resolved_at is null) = (resolution is null))
);
create index editorial_observations_version_ix on private.editorial_observations(version_id, raised_at);

create or replace function private.editorial_observations_guard() returns trigger language plpgsql as $$
declare actor uuid := content.current_actor(); cid uuid; st text; jurist boolean;
begin
  if tg_op = 'DELETE' then
    raise exception 'Une observation ne se supprime pas : elle se traite' using errcode = 'insufficient_privilege';
  end if;
  select content_id, status::text into cid, st from content.legal_content_versions where id = new.version_id;
  jurist := coalesce(private.actor_can_content(actor, 'content.review', cid) or private.actor_can_content(actor, 'content.validate', cid), false);
  if tg_op = 'INSERT' then
    if new.raised_by is distinct from actor or not jurist then
      raise exception 'Observation réservée à la relecture et à la validation, au nom de la personne connectée' using errcode = 'insufficient_privilege';
    end if;
    if new.response is not null or new.resolved_at is not null then
      raise exception 'Une observation naît ouverte' using errcode = 'check_violation';
    end if;
    if st not in ('source_check', 'in_review', 'changes_requested', 'validated', 'published') then
      raise exception 'Observation impossible au statut %', st using errcode = 'check_violation';
    end if;
    if new.statement_id is not null and (select version_id from content.knowledge_statements where id = new.statement_id) is distinct from new.version_id then
      raise exception 'La règle visée n''appartient pas à cette version' using errcode = 'check_violation';
    end if;
    insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
    values (cid, new.version_id, 'edited', actor, 'observation · ' || new.severity || ' · ' || new.section);
    return new;
  end if;
  if pg_trigger_depth() > 1 and new.statement_id is null and old.statement_id is not null then
    return new;   -- règle retirée par l'auteur : l'observation reste, sans son rattachement
  end if;
  if old.resolved_at is not null or (new.id, new.version_id, new.statement_id, new.section, new.severity, new.body, new.suggestion, new.raised_by, new.raised_at)
       is distinct from (old.id, old.version_id, old.statement_id, old.section, old.severity, old.body, old.suggestion, old.raised_by, old.raised_at) then
    raise exception 'Une observation ne se réécrit pas : y répondre ou la clore' using errcode = 'check_violation';
  end if;
  if new.resolved_at is not null then
    if new.resolved_by is distinct from actor or not jurist or actor = any(private.version_contributors(new.version_id)) then
      raise exception 'Clôture réservée à un juriste qui n''a pas rédigé cette version' using errcode = 'insufficient_privilege';
    end if;
    if (new.response_kind, new.response, new.responded_by, new.responded_at) is distinct from (old.response_kind, old.response, old.responded_by, old.responded_at) then
      raise exception 'Clore une observation ne modifie pas la réponse' using errcode = 'check_violation';
    end if;
    new.resolved_at := now();
  else
    if new.responded_by is distinct from actor or not coalesce(private.actor_can_content(actor, 'content.edit', cid), false) then
      raise exception 'Réponse réservée à la rédaction, au nom de la personne connectée' using errcode = 'insufficient_privilege';
    end if;
    new.responded_at := now();
  end if;
  insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
  values (cid, new.version_id, 'edited', actor, 'observation ' || case when new.resolved_at is null then 'traitée' else 'close' end || ' · ' || new.section);
  return new;
end $$;
create trigger editorial_observations_guard before insert or update or delete on private.editorial_observations
  for each row execute function private.editorial_observations_guard();

alter table private.editorial_reviews add column reservations text not null default '' check (length(reservations) <= 5000);

-- ================================================================ 5. Empreinte et dossier de validation
-- L'empreinte couvre aussi les règles structurées, leurs sources et leurs délais. Une version sans règle structurée
-- garde exactement la même empreinte qu'avant.
create or replace function content.version_fingerprint(p_version uuid) returns text
language sql stable security definer set search_path = pg_catalog, content as $$
  select md5(jsonb_build_array(
    v.title, v.summary, v.legal_issue, v.sections, v.rights_obligations, v.keywords, v.valid_from, v.valid_to,
    v.language_code, v.translation_of_id,
    (select coalesce(jsonb_agg(jsonb_build_array(s.source_version_id, s.section, s.section_detail, s.pinpoint, s.supporting_excerpt)
                     order by s.source_version_id, s.section, s.pinpoint), '[]'::jsonb)
       from content.legal_content_version_sources s where s.version_id = v.id)
  )::text || coalesce((
    select string_agg(jsonb_build_array(k.id, k.parent_id, k.kind, k.section, k.position, k.statement, k.scope_note, k.jurisdiction_id, k.valid_from,
             k.valid_to, k.abrogated_on, k.is_transitional, k.transitional_note,
             (select jsonb_build_array(d.amount, d.unit, d.start_event, d.consequence, d.extendable) from content.knowledge_deadlines d where d.statement_id = k.id),
             (select jsonb_agg(jsonb_build_array(ks.source_version_id, ks.pinpoint, ks.supporting_excerpt) order by ks.source_version_id, ks.pinpoint)
                from content.knowledge_statement_sources ks where ks.statement_id = k.id))::text, '|' order by k.id)
      from content.knowledge_statements k where k.version_id = v.id), ''))
  from content.legal_content_versions v where v.id = p_version
$$;

create or replace function private.editorial_review_competence() returns trigger language plpgsql as $$
declare v record; langs text[];
begin
  if new.reviewer_id = any(private.version_contributors(new.version_id)) then
    raise exception 'Quatre yeux : une personne qui a contribué à cette version ne la relit ni ne la valide' using errcode = 'check_violation';
  end if;
  select ve.language_code, ve.translation_of_id, o.language_code as origin_language, c.country_id into v
    from content.legal_content_versions ve join content.legal_contents c on c.id = ve.content_id
    left join content.legal_content_versions o on o.id = ve.translation_of_id where ve.id = new.version_id;
  if new.kind = 'legal_validation' and new.decision = 'approve' and v.translation_of_id is not null then
    select work_languages into langs from private.professional_profiles where user_id = new.reviewer_id and country_id = v.country_id;
    if not coalesce(langs @> array[v.language_code, v.origin_language], false) then
      raise exception 'Traduction juridique : le validateur doit avoir % et % parmi ses langues de travail', v.origin_language, v.language_code
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger editorial_reviews_competence before insert on private.editorial_reviews
  for each row execute function private.editorial_review_competence();

create or replace function private.citation_check_independence() returns trigger language plpgsql as $$
begin
  if new.checked_by = any(private.version_contributors(new.version_id)) then
    raise exception 'Quatre yeux : une personne qui a contribué à cette version ne contrôle pas ses extraits' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger citation_checks_independence before insert on private.citation_checks
  for each row execute function private.citation_check_independence();

-- Complète l'instantané de 0011 (s'exécute après lui, ordre alphabétique) : tout ce que la relecture a porté.
create or replace function private.editorial_review_snapshot_dossier() returns trigger language plpgsql as $$
begin
  new.reviewer_snapshot := coalesce(new.reviewer_snapshot, '{}'::jsonb) || jsonb_build_object(
    'identity', (select jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'register_reference', p.register_reference,
                        'work_languages', p.work_languages)
                   from private.professional_profiles p join content.legal_contents c on c.country_id = p.country_id
                   join content.legal_content_versions v on v.content_id = c.id
                  where p.user_id = new.reviewer_id and v.id = new.version_id),
    'version', (select jsonb_build_object('no', v.version_no, 'language', v.language_code, 'title', v.title, 'valid_from', v.valid_from, 'valid_to', v.valid_to,
                        'translation_of', v.translation_of_id) from content.legal_content_versions v where v.id = new.version_id),
    'citations', coalesce((select jsonb_agg(jsonb_build_object('source', s.title, 'official', s.is_official, 'url', s.url, 'version', sv.version_label,
                        'in_force_from', sv.in_force_from, 'in_force_to', sv.in_force_to, 'pinpoint', vs.pinpoint, 'section', vs.section) order by s.title, vs.pinpoint)
                   from content.legal_content_version_sources vs join content.legal_source_versions sv on sv.id = vs.source_version_id
                   join content.legal_sources s on s.id = sv.source_id where vs.version_id = new.version_id), '[]'::jsonb),
    'observations', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'severity', o.severity, 'section', o.section, 'body', o.body,
                        'response', o.response, 'resolution', o.resolution) order by o.raised_at)
                   from private.editorial_observations o where o.version_id = new.version_id), '[]'::jsonb));
  return new;
end $$;
create trigger editorial_reviews_snapshot_dossier before insert on private.editorial_reviews
  for each row execute function private.editorial_review_snapshot_dossier();

-- ================================================================ 6. Traductions : même structure que l'original
alter table content.knowledge_statements add column translated_from_id uuid references content.knowledge_statements(id) on delete restrict;
create unique index knowledge_statements_translated_ux on content.knowledge_statements(version_id, translated_from_id) where translated_from_id is not null;

-- Écarts de structure entre une traduction et l'original (codes lisibles par l'atelier). Vide = même structure.
create or replace function content.translation_gaps(p_version uuid) returns table(code text, detail text) language sql stable as $$
  with t as (select * from content.legal_content_versions where id = p_version and translation_of_id is not null),
       o as (select o.* from content.legal_content_versions o join t on t.translation_of_id = o.id),
       ts as (select s.*, d.amount, d.unit, d.extendable from content.knowledge_statements s left join content.knowledge_deadlines d on d.statement_id = s.id where s.version_id = p_version),
       os as (select s.*, d.amount, d.unit, d.extendable from content.knowledge_statements s left join content.knowledge_deadlines d on d.statement_id = s.id
               where s.version_id = (select id from o)),
       keys as (select unnest(array['situation','rule','conditions','exceptions','procedure','deadlines','documents_needed','competent_bodies','regional_variants']) as k)
  select 'section_missing', k from keys, t, o where btrim(coalesce(o.sections ->> k, '')) <> '' and btrim(coalesce(t.sections ->> k, '')) = ''
  union all select 'section_added', k from keys, t, o where btrim(coalesce(o.sections ->> k, '')) = '' and btrim(coalesce(t.sections ->> k, '')) <> ''
  union all select 'section_missing', 'rights_obligations' from t, o where btrim(o.rights_obligations) <> '' and btrim(t.rights_obligations) = ''
  union all select 'section_added', 'rights_obligations' from t, o where btrim(o.rights_obligations) = '' and btrim(t.rights_obligations) <> ''
  union all select 'validity_differs', coalesce(o.valid_from::text, '—') || ' / ' || coalesce(o.valid_to::text, '—') from t, o
    where (o.valid_from, o.valid_to) is distinct from (t.valid_from, t.valid_to)
  union all select 'statement_missing', os.kind || ' · ' || left(os.statement, 120) from os where not exists (select 1 from ts where ts.translated_from_id = os.id)
  union all select 'statement_added', ts.kind || ' · ' || left(ts.statement, 120) from ts where ts.translated_from_id is null or not exists (select 1 from os where os.id = ts.translated_from_id)
  union all select 'statement_differs', os.kind || ' · ' || left(os.statement, 120) from os join ts on ts.translated_from_id = os.id
    where (os.kind, os.section, os.jurisdiction_id, os.valid_from, os.valid_to, os.abrogated_on, os.is_transitional, os.scope_note = '')
          is distinct from (ts.kind, ts.section, ts.jurisdiction_id, ts.valid_from, ts.valid_to, ts.abrogated_on, ts.is_transitional, ts.scope_note = '')
       or os.parent_id is distinct from (select p.translated_from_id from ts p where p.id = ts.parent_id)
  union all select 'deadline_differs', os.amount || ' ' || os.unit || ' · ' || left(os.statement, 100) from os join ts on ts.translated_from_id = os.id
    where (os.amount, os.unit, os.extendable) is distinct from (ts.amount, ts.unit, ts.extendable)
  union all select 'original_superseded', 'v' || n.version_no from o join content.legal_content_versions n
    on n.content_id = o.content_id and n.language_code = o.language_code and n.version_no > o.version_no and n.status::text = 'published'
$$;

-- ================================================================ 7. Suspension d'une fiche publiée
create table content.content_suspensions (
  id         uuid primary key default gen_random_uuid(),
  content_id uuid not null references content.legal_contents(id) on delete restrict,
  action     text not null check (action in ('suspend', 'lift')),
  reason     text not null check (length(btrim(reason)) between 5 and 2000),
  actor_id   uuid not null references private.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index content_suspensions_ix on content.content_suspensions(content_id, created_at desc);
create or replace function content.content_suspended(p_content uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, content as $$
  select coalesce((select s.action = 'suspend' from content.content_suspensions s where s.content_id = p_content
                    order by s.created_at desc, s.id desc limit 1), false)
$$;
revoke all on function content.content_suspended(uuid) from public;
create or replace function content.content_suspensions_check() returns trigger language plpgsql as $$
declare actor uuid := content.current_actor(); needed text := case new.action when 'suspend' then 'content.flag' else 'content.validate' end;
begin
  if actor is null or new.actor_id is distinct from actor or not coalesce(private.actor_can_content(actor, needed, new.content_id), false) then
    raise exception 'Suspension : permission % requise, au nom de la personne connectée', needed using errcode = 'insufficient_privilege';
  end if;
  if (new.action = 'suspend') = content.content_suspended(new.content_id) then
    raise exception 'Fiche déjà dans cet état' using errcode = 'check_violation';
  end if;
  if new.action = 'lift' and exists (select 1 from content.legal_content_versions v where v.content_id = new.content_id
       and v.status::text = 'published' and (v.author_id = actor or actor = any(private.version_contributors(v.id)))) then
    raise exception 'Quatre yeux : la suspension est levée par un validateur qui n''a pas rédigé la fiche' using errcode = 'insufficient_privilege';
  end if;
  new.created_at := clock_timestamp();
  insert into private.editorial_events (content_id, kind, actor_id, note)
  values (new.content_id, 'edited', actor, left(case new.action when 'suspend' then 'fiche suspendue · ' else 'suspension levée · ' end || new.reason, 2000));
  return new;
end $$;
create trigger content_suspensions_check before insert on content.content_suspensions
  for each row execute function content.content_suspensions_check();
create trigger content_suspensions_append_only before update or delete on content.content_suspensions
  for each row execute function private.append_only();

create or replace function content.version_currently_reliable(p_version uuid, p_content uuid, p_country uuid, p_review_due date)
returns boolean language sql stable security definer set search_path = pg_catalog, content, private as $$
  select (p_review_due is null or p_review_due >= current_date)
     and not content.content_suspended(p_content)
     and not exists (select 1 from private.editorial_alerts a
                      where a.resolved_at is null and a.blocking and a.content_id = p_content
                        and (a.version_id is null or a.version_id = p_version))
     and exists (select 1
                   from content.legal_content_version_sources vs
                   join content.legal_source_versions sv on sv.id = vs.source_version_id
                   join content.legal_sources s on s.id = sv.source_id
                  where vs.version_id = p_version
                    and s.is_official and s.status = 'active' and sv.verification_status = 'verified'
                    and s.country_id = p_country
                    and sv.in_force_from <= current_date
                    and (sv.in_force_to is null or sv.in_force_to > current_date))
$$;

-- ================================================================ Garde commune au changement de statut (3, 4, 6, 1)
create or replace function content.version_independence() returns trigger language plpgsql as $$
declare actor uuid := content.current_actor(); bad text;
begin
  if new.status = old.status or new.status::text not in ('in_review', 'validated', 'published') then return new; end if;
  if actor is distinct from new.author_id and actor = any(private.version_contributors(new.id)) then
    raise exception 'Quatre yeux : une personne qui a contribué à cette version ne la contrôle, ne la valide ni ne la publie'
      using errcode = 'insufficient_privilege';
  end if;
  if new.status::text = 'validated' and private.policy_enabled('distinct_reviewer_validator') and not exists (
       select 1 from private.editorial_reviews r where r.version_id = new.id and r.kind = 'legal_review' and r.decision = 'approve'
          and r.reviewer_id <> actor and r.created_at >= old.status_changed_at and r.fingerprint = content.version_fingerprint(new.id)) then
    raise exception 'Validation refusée : la relecture juridique doit venir d''une autre personne que le validateur' using errcode = 'check_violation';
  end if;
  if new.status::text = 'published' and private.policy_enabled('distinct_publisher') and actor = old.validated_by then
    raise exception 'Publication refusée : le validateur ne publie pas lui-même' using errcode = 'insufficient_privilege';
  end if;
  if new.status::text in ('validated', 'published') and exists (select 1 from private.editorial_observations o
       where o.version_id = new.id and o.resolved_at is null and o.severity in ('blocking', 'major')) then
    raise exception 'Observation bloquante ou majeure non close sur cette version' using errcode = 'check_violation';
  end if;
  if new.status::text = 'validated' and new.translation_of_id is not null then
    select string_agg(g.code || ' (' || g.detail || ')', ' ; ') into bad from (select * from content.translation_gaps(new.id) limit 5) g;
    if bad is not null then
      raise exception 'Traduction non conforme à l''original : %', bad using errcode = 'check_violation';
    end if;
  end if;
  -- Quand le texte de l'article est enregistré, l'extrait cité doit s'y trouver mot pour mot, dans un article vérifié.
  select string_agg(distinct vs.pinpoint, ' ; ') into bad
    from content.legal_content_version_sources vs
   where vs.version_id = new.id
     and exists (select 1 from content.legal_source_provisions p where p.source_version_id = vs.source_version_id and content.pinpoint_matches(vs.pinpoint, p.article))
     and not exists (select 1 from content.legal_source_provisions p where p.source_version_id = vs.source_version_id
                       and content.pinpoint_matches(vs.pinpoint, p.article) and p.verified_by is not null
                       and position(content.normalize_legal_text(vs.supporting_excerpt) in content.normalize_legal_text(p.body)) > 0);
  if bad is not null then
    raise exception 'Extrait absent du texte officiel enregistré, ou article non vérifié (%)', bad using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger legal_content_versions_independence before update of status on content.legal_content_versions
  for each row execute function content.version_independence();

-- ================================================================ 8. Titres protégés
create or replace function private.protected_title_check() returns trigger language plpgsql as $$
declare p record;
begin
  select profession, register_reference into p from private.professional_profiles where id = new.profile_id;
  if new.action = 'verify' and p.profession in ('lawyer', 'notary', 'bailiff')
     and (new.evidence_kind is distinct from 'official_register' or new.register_url is null or length(btrim(p.register_reference)) = 0) then
    raise exception 'Titre protégé (avocat, notaire, huissier de justice) : vérification uniquement sur le registre officiel, avec l''adresse consultée et la référence d''inscription du profil'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger professional_verification_protected_title before insert on private.professional_verification_events
  for each row execute function private.protected_title_check();

-- Une langue de travail ajoutée après la vérification donne un droit nouveau (valider des traductions) : à recontrôler.
create or replace function private.profile_languages_recheck() returns trigger language plpgsql as $$
begin
  if old.verification_status = 'verified' and new.verification_status = 'verified' and not (old.work_languages @> new.work_languages) then
    new.verification_status := 'under_review';
  end if;
  return new;
end $$;
create trigger professional_profiles_languages_tg before update of work_languages on private.professional_profiles
  for each row execute function private.profile_languages_recheck();

-- Mention affichable : une CLÉ de traduction. « …_verified » n'existe que pour un contrôle valable aujourd'hui.
create or replace view private.v_professional_titles as
select p.id as profile_id, p.user_id, p.country_id, p.profession, x.ok as verified, p.verified_at, p.verification_expires_on,
       (select e.register_url from private.professional_verification_events e where e.profile_id = p.id and e.action = 'verify'
         order by e.created_at desc limit 1) as register_url,
       case when p.profession in ('mediator', 'expert') then p.profession || '_see_credentials'
            when p.profession in ('lawyer', 'notary', 'bailiff', 'magistrate') then p.profession || case when x.ok then '_verified' else '_declared' end
            when p.profession in ('jurist', 'in_house_jurist', 'law_graduate', 'academic') then case when x.ok then 'jurist_diploma_checked' else 'jurist_declared' end
            else 'other_declared' end as label_key
from private.professional_profiles p
cross join lateral (select p.verification_status = 'verified' and p.account_status = 'active' and p.verification_expires_on >= current_date as ok) x;

-- ================================================================ Droits du rôle de lecture
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'loi_claire_content_reader') then
    execute 'revoke all on content.legal_source_provisions, content.legal_amendments, content.legal_amendment_targets, content.content_suspensions from loi_claire_content_reader';
    execute 'grant execute on function content.content_suspended(uuid) to loi_claire_content_reader';
  end if;
end $$;
