-- 0011 · Gouvernance juridique et retrait immédiat de Lawgan (prompt maître, lot P1).
-- Migration ADDITIVE : aucune table, colonne, contrainte ni donnée supprimée.
--
--   1. content.lawgan_exclusions : retirer une fiche de Lawgan tout de suite (sans attendre le circuit éditorial),
--      sans la retirer du site ; remise en service par une personne qui peut valider. Journal en ajout seul.
--   2. private.editorial_reviews.reviewer_snapshot : chaque relecture ou validation FIGE la qualification de la
--      personne au moment de l'acte (profession, statut de vérification, juridictions, pays, matière, version exacte,
--      sources examinées). Un profil modifié plus tard ne change pas l'historique.
--   (Les professions « médiateur » et « expert » exigent de remplacer une contrainte : instruction refusée par le
--    garde-fou des migrations sans accord écrit de la direction. Reportée, voir docs/audit/04-plan-execution.md.)
--   4. content.legal_sources.hierarchy_level : niveau dans la hiérarchie des sources (1 à 6).

-- ---------------------------------------------------------------- 1. Retrait de Lawgan
create table content.lawgan_exclusions (
  id         uuid primary key default gen_random_uuid(),
  content_id uuid not null references content.legal_contents(id) on delete restrict,
  action     text not null check (action in ('exclude', 'restore')),
  reason     text not null check (length(btrim(reason)) between 5 and 2000),
  report_id  uuid references private.lawgan_reports(id) on delete restrict,
  actor_id   uuid not null references private.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index lawgan_exclusions_content_ix on content.lawgan_exclusions(content_id, created_at desc);

create or replace function content.lawgan_exclusion_check() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
  needed text := case new.action when 'exclude' then 'content.flag' else 'content.validate' end;
begin
  if actor is null or new.actor_id is distinct from actor then
    raise exception 'Retrait Lawgan : enregistré au nom de la personne connectée uniquement' using errcode = 'insufficient_privilege';
  end if;
  -- Retirer est large (toute personne qui peut signaler) ; remettre en service exige de pouvoir valider.
  if not private.actor_can_content(actor, needed, new.content_id) then
    raise exception 'Retrait Lawgan : permission % requise', needed using errcode = 'insufficient_privilege';
  end if;
  new.created_at := clock_timestamp();
  return new;
end $$;
create trigger lawgan_exclusions_check before insert on content.lawgan_exclusions
  for each row execute function content.lawgan_exclusion_check();
create trigger lawgan_exclusions_append_only before update or delete on content.lawgan_exclusions
  for each row execute function private.append_only();

create or replace function content.lawgan_excluded(p_content uuid) returns boolean language sql stable as $$
  select coalesce((select e.action = 'exclude' from content.lawgan_exclusions e
                    where e.content_id = p_content order by e.created_at desc, e.id desc limit 1), false)
$$;
-- Dans la vue, la condition est écrite en sous-requête (droits du propriétaire de la vue) : le rôle de lecture
-- n'a aucun accès direct à la table des retraits.

-- Même liste de colonnes, même ordre : seule la condition change (une fiche retirée n'est plus lue par Lawgan).
create or replace view content.v_lawgan_corpus as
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
  and v.valid_from <= current_date and (v.valid_to is null or v.valid_to > current_date)
  and coalesce((select e.action = 'exclude' from content.lawgan_exclusions e
                 where e.content_id = c.id order by e.created_at desc, e.id desc limit 1), false) = false;

-- ---------------------------------------------------------------- 2. Instantané de qualification
alter table private.editorial_reviews add column reviewer_snapshot jsonb;

create or replace function private.editorial_review_snapshot() returns trigger language plpgsql as $$
declare
  ct record;
  pp record;
begin
  select c.id, c.country_id, co.iso2, cat.slug as category, c.subcategory,
         (select coalesce(array_agg(j.code order by j.code), '{}') from content.legal_content_jurisdictions lj
            join content.jurisdictions j on j.id = lj.jurisdiction_id where lj.content_id = c.id) as jurisdictions
    into ct
    from content.legal_content_versions v
    join content.legal_contents c on c.id = v.content_id
    join content.countries co on co.id = c.country_id
    join content.legal_categories cat on cat.id = c.category_id
   where v.id = new.version_id;
  select p.id, p.profession, p.function, p.verification_status, p.verified_at, p.verification_expires_on,
         (length(btrim(p.register_reference)) > 0) as has_register_reference,
         (select coalesce(array_agg(j.code order by j.code), '{}') from private.professional_jurisdictions pj
            join content.jurisdictions j on j.id = pj.jurisdiction_id where pj.profile_id = p.id) as jurisdictions
    into pp
    from private.professional_profiles p
   where p.user_id = new.reviewer_id and p.country_id = ct.country_id;
  new.reviewer_snapshot := jsonb_build_object(
    'taken_at', now(),
    'reviewer_id', new.reviewer_id,
    'country', ct.iso2,
    'category', ct.category,
    'subcategory', ct.subcategory,
    'content_jurisdictions', to_jsonb(ct.jurisdictions),
    'version_fingerprint', new.fingerprint,
    'sources_examined', coalesce((select jsonb_agg(distinct vs.source_version_id) from content.legal_content_version_sources vs
                                   where vs.version_id = new.version_id), '[]'::jsonb),
    'profile', case when pp.id is null then null else jsonb_build_object(
      'id', pp.id, 'profession', pp.profession, 'function', pp.function,
      'verification_status', pp.verification_status, 'verified_at', pp.verified_at,
      'verification_expires_on', pp.verification_expires_on,
      'has_register_reference', pp.has_register_reference,
      'jurisdictions', to_jsonb(pp.jurisdictions)) end
  );
  return new;
end $$;
-- Nom choisi pour s'exécuter APRÈS editorial_reviews_check (ordre alphabétique), qui calcule l'empreinte.
create trigger editorial_reviews_snapshot before insert on private.editorial_reviews
  for each row execute function private.editorial_review_snapshot();

-- ---------------------------------------------------------------- 4. Hiérarchie des sources
-- 1 Constitution et traités · 2 lois, décrets, ordonnances · 3 arrêtés et règlements · 4 jurisprudence ·
-- 5 guides officiels · 6 doctrine et sources secondaires. Valeur proposée d'après le type ; un éditeur peut la corriger.
alter table content.legal_sources add column hierarchy_level smallint check (hierarchy_level between 1 and 6);

create or replace function content.default_hierarchy_level(k text) returns smallint language sql immutable as $$
  select case k when 'legislation' then 2 when 'official_publication' then 2 when 'regulation' then 3
                when 'case_law' then 4 when 'official_guidance' then 5 else 6 end::smallint
$$;
create or replace function content.legal_sources_hierarchy() returns trigger language plpgsql as $$
begin
  if new.hierarchy_level is null then new.hierarchy_level := content.default_hierarchy_level(new.kind::text); end if;
  return new;
end $$;
create trigger legal_sources_hierarchy before insert or update on content.legal_sources
  for each row execute function content.legal_sources_hierarchy();
-- Aucune mise à jour des lignes existantes (le garde-fou des migrations l'interdit sans accord écrit) : pour une source
-- antérieure, le niveau effectif se lit avec coalesce(hierarchy_level, content.default_hierarchy_level(kind::text)).

-- Le rôle de lecture voit la vue (déjà accordée) ; il ne lit pas la table des retraits (droits par défaut du schéma
-- retirés explicitement : qui a retiré quoi est une donnée interne).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'loi_claire_content_reader') then
    execute 'revoke all on content.lawgan_exclusions from loi_claire_content_reader';
  end if;
end $$;
