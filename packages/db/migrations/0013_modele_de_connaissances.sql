-- 0013 · Modèle de connaissances : affirmations structurées d'une fiche, reliées chacune à leur source.
--
-- Migration ADDITIVE : uniquement des créations (tables, fonctions, déclencheurs, vues). Aucune ligne existante n'est
-- modifiée ni supprimée ; les fiches existantes restent valides telles quelles (une fiche sans affirmation structurée
-- se valide comme avant). Retour arrière : migrations/rollback/0013_modele_de_connaissances.down.sql.
--
-- Ce qui existait déjà et reste la référence :
--   * versions temporelles des fiches (valid_from / valid_to) et des sources (in_force_from / in_force_to) ;
--   * lien section de fiche ↔ version précise d'une source, avec l'extrait qui la fonde ;
--   * historique de validation en ajout seul (private.editorial_events, editorial_reviews, citation_checks).
--
-- Ce que 0013 ajoute :
--   1. des AFFIRMATIONS typées dans une version de fiche : règle, condition, exception, dérogation, régime particulier,
--      délai, étape de procédure, définition — avec leur rattachement (une exception vise une règle précise) ;
--   2. le lien AFFIRMATION ↔ SOURCE : chaque affirmation cite une version de source déjà citée (et donc contrôlée)
--      par la version de la fiche, avec l'article et l'extrait exact ;
--   3. des DÉLAIS structurés (durée, unité, point de départ, conséquence) au lieu d'un simple texte ;
--   4. des RELATIONS entre fiches (prérequis, voir aussi, exception à, régime particulier de, remplace…), jamais
--      supprimées : une relation se clôt, avec motif, et reste dans l'historique ;
--   5. des règles en base : affirmations figées dès la relecture juridique, permission content.edit exigée,
--      validation refusée si une affirmation n'a pas de source ou si un délai n'est pas structuré ;
--   6. des vues pour Lawgan, limitées aux versions publiées, en vigueur et non retirées.

-- ---------------------------------------------------------------- 1. Affirmations
create table content.knowledge_statements (
  id              uuid primary key default gen_random_uuid(),
  version_id      uuid not null references content.legal_content_versions(id) on delete restrict,
  parent_id       uuid references content.knowledge_statements(id) on delete restrict,
  kind            text not null check (kind in (
                    'rule', 'condition', 'exception', 'derogation', 'special_regime', 'deadline', 'procedure_step', 'definition')),
  section         text not null check (section in (
                    'summary', 'situation', 'rule', 'conditions', 'exceptions', 'procedure', 'deadlines',
                    'documents_needed', 'competent_bodies', 'regional_variants')),
  position        smallint not null default 1 check (position between 1 and 500),
  statement       text not null check (length(statement) between 5 and 2000),
  -- Régime particulier : à qui ou à quoi il s'applique (ex. « baux de résidence principale conclus avant … »).
  scope_note      text not null default '' check (length(scope_note) <= 500),
  -- Juridiction plus étroite que la fiche (ex. une seule Région) : facultatif, toujours du même pays.
  jurisdiction_id uuid references content.jurisdictions(id) on delete restrict,
  -- Validité propre (régime transitoire, dérogation temporaire) : dans les limites de la version.
  valid_from      date,
  valid_to        date,
  created_by      uuid references private.users(id) on delete restrict,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (valid_to is null or valid_from is null or valid_to > valid_from),
  check (parent_id is null or parent_id <> id),
  -- Une condition, une exception ou une dérogation n'existe jamais seule : elle vise une affirmation précise.
  constraint knowledge_statements_parent_ck check (kind not in ('condition', 'exception', 'derogation') or parent_id is not null),
  -- Une règle ou une définition est une racine.
  constraint knowledge_statements_root_ck check (kind not in ('rule', 'definition') or parent_id is null),
  -- Un régime particulier dit toujours à qui il s'applique.
  constraint knowledge_statements_scope_ck check (kind <> 'special_regime' or length(scope_note) >= 5)
);
create index knowledge_statements_version_ix on content.knowledge_statements(version_id, section, position);
create index knowledge_statements_parent_ix on content.knowledge_statements(parent_id);
create trigger knowledge_statements_touch before update on content.knowledge_statements
  for each row execute function content.touch_updated_at();

-- ---------------------------------------------------------------- 2. Affirmation ↔ source
create table content.knowledge_statement_sources (
  statement_id       uuid not null references content.knowledge_statements(id) on delete restrict,
  source_version_id  uuid not null references content.legal_source_versions(id) on delete restrict,
  pinpoint           text not null default '' check (length(pinpoint) <= 200),
  supporting_excerpt text not null check (length(supporting_excerpt) between 10 and 4000),
  created_at         timestamptz not null default now(),
  primary key (statement_id, source_version_id, pinpoint)
);

-- ---------------------------------------------------------------- 3. Délais structurés
create table content.knowledge_deadlines (
  statement_id uuid primary key references content.knowledge_statements(id) on delete restrict,
  amount       integer not null check (amount between 1 and 3650),
  unit         text not null check (unit in ('calendar_day', 'working_day', 'week', 'month', 'year')),
  start_event  text not null check (length(start_event) between 5 and 300),   -- point de départ (ex. « fin du bail »)
  consequence  text not null default '' check (length(consequence) <= 1000),  -- ce qui se passe si le délai est dépassé
  extendable   boolean not null default false,                                -- prorogeable (selon la source)
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger knowledge_deadlines_touch before update on content.knowledge_deadlines
  for each row execute function content.touch_updated_at();

-- ---------------------------------------------------------------- 4. Règles d'écriture (même logique que les citations)
-- Modifiable tant que la version n'est pas en relecture juridique, par une personne autorisée à rédiger pour ce pays
-- et ces juridictions ; chaque modification est inscrite dans l'historique éditorial (ajout seul).
create or replace function content.knowledge_write_guard(p_version uuid) returns uuid language plpgsql stable as $$
declare
  st text;
  cid uuid;
  actor uuid := content.current_actor();
begin
  select ve.status::text, ve.content_id into st, cid from content.legal_content_versions ve where ve.id = p_version;
  if st is null then
    raise exception 'Version de fiche introuvable' using errcode = 'foreign_key_violation';
  end if;
  if st not in ('draft', 'writing', 'source_check', 'changes_requested') then
    raise exception 'Affirmations figées pour une version % : créer une nouvelle version', st using errcode = 'check_violation';
  end if;
  if not private.actor_can_content(actor, 'content.edit', cid) then
    raise exception 'Modification refusée : permission content.edit requise pour ce pays et ces juridictions'
      using errcode = 'insufficient_privilege';
  end if;
  return cid;
end $$;

create or replace function content.knowledge_statements_guard() returns trigger language plpgsql as $$
declare
  cid uuid;
  v record;
  p record;
begin
  if tg_op = 'UPDATE' and new.version_id <> old.version_id then
    raise exception 'Une affirmation ne change pas de version' using errcode = 'check_violation';
  end if;
  cid := content.knowledge_write_guard(coalesce(new.version_id, old.version_id));
  if tg_op = 'DELETE' then
    insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
    values (cid, old.version_id, 'edited', content.current_actor(), left('affirmation retirée · ' || old.kind || ' · ' || old.statement, 200));
    return old;
  end if;

  select ve.valid_from, ve.valid_to, c.country_id into v
    from content.legal_content_versions ve join content.legal_contents c on c.id = ve.content_id where ve.id = new.version_id;

  if new.parent_id is not null then
    select s.version_id, s.kind into p from content.knowledge_statements s where s.id = new.parent_id;
    if p.version_id is distinct from new.version_id then
      raise exception 'Une affirmation ne vise qu''une affirmation de la même version' using errcode = 'check_violation';
    end if;
    -- Rattachements admis (pas de chaîne d'exceptions d'exceptions ni de cycle).
    if p.kind in ('condition', 'exception', 'derogation', 'definition')
       or (new.kind = 'special_regime' and p.kind <> 'rule')
       or (new.kind = 'procedure_step' and p.kind not in ('rule', 'special_regime'))
       or (new.kind = 'deadline' and p.kind not in ('rule', 'special_regime', 'procedure_step')) then
      raise exception 'Rattachement impossible : % sous %', new.kind, p.kind using errcode = 'check_violation';
    end if;
  end if;

  if new.jurisdiction_id is not null
     and (select country_id from content.jurisdictions where id = new.jurisdiction_id) is distinct from v.country_id then
    raise exception 'Juridiction d''un autre pays que la fiche : les droits de deux pays ne se mélangent jamais' using errcode = 'check_violation';
  end if;

  if (new.valid_from is not null and v.valid_from is not null and new.valid_from < v.valid_from)
     or (new.valid_to is not null and v.valid_to is not null and new.valid_to > v.valid_to) then
    raise exception 'La validité d''une affirmation reste dans celle de la version' using errcode = 'check_violation';
  end if;

  insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
  values (cid, new.version_id, 'edited', content.current_actor(),
          left(case tg_op when 'INSERT' then 'affirmation ajoutée · ' else 'affirmation modifiée · ' end || new.kind || ' · ' || new.statement, 200));
  return new;
end $$;
create trigger knowledge_statements_guard before insert or update or delete on content.knowledge_statements
  for each row execute function content.knowledge_statements_guard();

create or replace function content.knowledge_statement_sources_guard() returns trigger language plpgsql as $$
declare
  vid uuid;
  cid uuid;
begin
  select version_id into vid from content.knowledge_statements where id = coalesce(new.statement_id, old.statement_id);
  cid := content.knowledge_write_guard(vid);
  if tg_op = 'DELETE' then
    insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
    values (cid, vid, 'citation_removed', content.current_actor(), left('affirmation · ' || old.pinpoint, 200));
    return old;
  end if;
  if tg_op = 'UPDATE' and new.statement_id <> old.statement_id then
    raise exception 'Une citation ne change pas d''affirmation' using errcode = 'check_violation';
  end if;
  -- La source doit déjà être citée par la version : c'est elle que la relecture et la validation contrôlent
  -- (private.citation_checks). Une affirmation ne peut donc pas introduire une source non vérifiée.
  if not exists (select 1 from content.legal_content_version_sources vs
                  where vs.version_id = vid and vs.source_version_id = new.source_version_id) then
    raise exception 'Source non citée par la version : la citer d''abord dans la fiche pour qu''elle soit contrôlée'
      using errcode = 'check_violation';
  end if;
  insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
  values (cid, vid, 'citation_added', content.current_actor(), left('affirmation · ' || new.pinpoint, 200));
  return new;
end $$;
create trigger knowledge_statement_sources_guard before insert or update or delete on content.knowledge_statement_sources
  for each row execute function content.knowledge_statement_sources_guard();

create or replace function content.knowledge_deadlines_guard() returns trigger language plpgsql as $$
declare
  s record;
  cid uuid;
begin
  select version_id, kind into s from content.knowledge_statements where id = coalesce(new.statement_id, old.statement_id);
  cid := content.knowledge_write_guard(s.version_id);
  if tg_op = 'DELETE' then
    insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
    values (cid, s.version_id, 'edited', content.current_actor(), 'délai structuré retiré');
    return old;
  end if;
  if s.kind <> 'deadline' then
    raise exception 'Seule une affirmation de type « délai » porte un délai structuré' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and new.statement_id <> old.statement_id then
    raise exception 'Un délai ne change pas d''affirmation' using errcode = 'check_violation';
  end if;
  insert into private.editorial_events (content_id, version_id, kind, actor_id, note)
  values (cid, s.version_id, 'edited', content.current_actor(),
          left('délai structuré · ' || new.amount || ' ' || new.unit || ' · ' || new.start_event, 200));
  return new;
end $$;
create trigger knowledge_deadlines_guard before insert or update or delete on content.knowledge_deadlines
  for each row execute function content.knowledge_deadlines_guard();

-- ---------------------------------------------------------------- 5. Validation : affirmations complètes et sourcées
-- Ne s'applique qu'aux versions qui ONT des affirmations structurées (les fiches existantes ne changent pas de règle).
-- Contrôlé au passage en relecture juridique et à la validation.
create or replace function content.knowledge_validation_check() returns trigger language plpgsql as $$
declare
  missing integer;
begin
  if new.status::text not in ('in_review', 'validated') or new.status = old.status then
    return new;
  end if;
  if not exists (select 1 from content.knowledge_statements where version_id = new.id) then
    return new;
  end if;
  -- Chaque affirmation (sauf une définition) s'appuie sur au moins une source en vigueur à la date d'application.
  select count(*) into missing
    from content.knowledge_statements s
   where s.version_id = new.id and s.kind <> 'definition'
     and not exists (
       select 1 from content.knowledge_statement_sources ss
         join content.legal_source_versions sv on sv.id = ss.source_version_id
        where ss.statement_id = s.id
          and (new.valid_from is null or (sv.in_force_from <= new.valid_from and (sv.in_force_to is null or sv.in_force_to > new.valid_from))));
  if missing > 0 then
    raise exception '% affirmation(s) sans source en vigueur : impossible de passer en %', missing, new.status
      using errcode = 'check_violation';
  end if;
  -- Chaque délai est structuré (durée, unité, point de départ).
  if exists (select 1 from content.knowledge_statements s
              where s.version_id = new.id and s.kind = 'deadline'
                and not exists (select 1 from content.knowledge_deadlines d where d.statement_id = s.id)) then
    raise exception 'Délai non structuré : préciser durée, unité et point de départ avant de passer en %', new.status
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger legal_content_versions_knowledge_ck before update of status on content.legal_content_versions
  for each row execute function content.knowledge_validation_check();

-- ---------------------------------------------------------------- 6. Relations entre fiches (jamais supprimées)
create table content.content_relations (
  id              uuid primary key default gen_random_uuid(),
  from_content_id uuid not null references content.legal_contents(id) on delete restrict,
  to_content_id   uuid not null references content.legal_contents(id) on delete restrict,
  -- requires : à lire d'abord · see_also : voir aussi · exception_to : prévoit une exception à ·
  -- special_regime_of : régime particulier de · replaces : remplace (ancienne règle) · procedure_for : procédure pour
  kind            text not null check (kind in ('requires', 'see_also', 'exception_to', 'special_regime_of', 'replaces', 'procedure_for')),
  note            text not null default '' check (length(note) <= 500),
  created_by      uuid not null references private.users(id) on delete restrict,
  created_at      timestamptz not null default now(),
  ended_at        timestamptz,
  ended_by        uuid references private.users(id) on delete restrict,
  end_reason      text check (end_reason is null or length(end_reason) between 5 and 500),
  check (from_content_id <> to_content_id),
  constraint content_relations_end_ck check ((ended_at is null) = (ended_by is null) and (ended_at is null) = (end_reason is null))
);
-- Une seule relation active d'un type donné entre deux fiches.
create unique index content_relations_active_ux on content.content_relations(from_content_id, to_content_id, kind) where ended_at is null;
create index content_relations_to_ix on content.content_relations(to_content_id) where ended_at is null;

create or replace function content.content_relations_guard() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
begin
  if tg_op = 'DELETE' then
    raise exception 'Relation jamais supprimée : la clore avec un motif' using errcode = 'insufficient_privilege';
  end if;
  if not private.actor_can_content(actor, 'content.edit', new.from_content_id) then
    raise exception 'Relation refusée : permission content.edit requise pour ce pays et ces juridictions' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'INSERT' then
    if (select country_id from content.legal_contents where id = new.from_content_id)
       is distinct from (select country_id from content.legal_contents where id = new.to_content_id) then
      raise exception 'Relation entre fiches de pays différents : les droits de deux pays ne se mélangent jamais' using errcode = 'check_violation';
    end if;
    if new.created_by is distinct from actor or new.ended_at is not null then
      raise exception 'Relation créée au nom de la personne qui agit, et ouverte' using errcode = 'check_violation';
    end if;
    insert into private.editorial_events (content_id, kind, actor_id, note)
    values (new.from_content_id, 'edited', actor, left('relation ajoutée · ' || new.kind || ' · ' || new.to_content_id::text, 200));
    return new;
  end if;
  -- Mise à jour : seulement la clôture, une seule fois, au nom de la personne qui agit.
  if old.ended_at is not null
     or (new.from_content_id, new.to_content_id, new.kind, new.note, new.created_by, new.created_at)
        is distinct from (old.from_content_id, old.to_content_id, old.kind, old.note, old.created_by, old.created_at)
     or new.ended_at is null or new.ended_by is distinct from actor then
    raise exception 'Une relation ne se modifie pas : elle se clôt une fois, avec un motif' using errcode = 'check_violation';
  end if;
  insert into private.editorial_events (content_id, kind, actor_id, note)
  values (new.from_content_id, 'edited', actor, left('relation close · ' || new.kind || ' · ' || new.end_reason, 200));
  return new;
end $$;
create trigger content_relations_guard before insert or update or delete on content.content_relations
  for each row execute function content.content_relations_guard();
create trigger content_relations_no_truncate before truncate on content.content_relations
  for each statement execute function private.append_only();

-- ---------------------------------------------------------------- 7. Vues pour Lawgan (corpus publié seulement)
create or replace view content.v_lawgan_statements as
select s.id as statement_id, s.version_id, c.content_id, c.slug, c.language, s.parent_id, s.kind, s.section, s.position,
       s.statement, s.scope_note, j.code as jurisdiction, s.valid_from, s.valid_to,
       d.amount as deadline_amount, d.unit as deadline_unit, d.start_event as deadline_start, d.consequence as deadline_consequence,
       d.extendable as deadline_extendable
from content.knowledge_statements s
join content.v_lawgan_corpus c on c.version_id = s.version_id
left join content.jurisdictions j on j.id = s.jurisdiction_id
left join content.knowledge_deadlines d on d.statement_id = s.id
where (s.valid_from is null or s.valid_from <= current_date) and (s.valid_to is null or s.valid_to > current_date);

create or replace view content.v_lawgan_statement_citations as
select ss.statement_id, ss.source_version_id, ss.pinpoint, ss.supporting_excerpt,
       ls.title as source_title, ls.url as source_url, ls.kind::text as source_kind, ls.is_official,
       sv.version_label, sv.in_force_from, sv.in_force_to
from content.knowledge_statement_sources ss
join content.v_lawgan_statements st on st.statement_id = ss.statement_id
join content.legal_source_versions sv on sv.id = ss.source_version_id
join content.legal_sources ls on ls.id = sv.source_id;

create or replace view content.v_lawgan_relations as
select r.from_content_id, r.to_content_id, r.kind, a.slug as from_slug, b.slug as to_slug
from content.content_relations r
join content.legal_contents a on a.id = r.from_content_id and a.archived_at is null
join content.legal_contents b on b.id = r.to_content_id and b.archived_at is null
where r.ended_at is null;

-- Le rôle de lecture (recherche, Lawgan) lit les vues publiées, jamais les tables (brouillons, auteurs).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'loi_claire_content_reader') then
    execute 'revoke all on content.knowledge_statements, content.knowledge_statement_sources, content.knowledge_deadlines,
             content.content_relations from loi_claire_content_reader';
    execute 'grant select on content.v_lawgan_statements, content.v_lawgan_statement_citations, content.v_lawgan_relations
             to loi_claire_content_reader';
  end if;
end $$;
