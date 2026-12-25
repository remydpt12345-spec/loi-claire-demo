-- 0016 — Fiabilité des fiches publiées (prompt 2/5). Migration ADDITIVE : aucune table, colonne ni donnée supprimée.
--
-- 1. Liste de contrôle de validation : ajout du point « dispositions transitoires ».
-- 2. Validation et publication : chaque citation doit indiquer la disposition précise (article, paragraphe, page).
-- 3. Site public et Lawgan : une fiche publiée n'est plus montrée si elle est périmée ou contestée, c'est-à-dire si
--    sa date de révision est dépassée, si une alerte bloquante est ouverte sur elle, ou si plus aucune source
--    officielle vérifiée n'est en vigueur aujourd'hui. Elle reste intacte dans l'atelier, où l'équipe la révise.
--    Chaque langue est jugée sur ses propres citations (une traduction cite les sources de sa juridiction).
--    Mêmes colonnes et même ordre pour les vues : seules les conditions s'ajoutent.

-- ---------------------------------------------------------------- 1. Liste de contrôle
create or replace function private.checklist_keys() returns text[] language sql immutable as $$
  select array['references', 'territory', 'temporal_validity', 'conditions', 'exceptions', 'deadlines',
               'transitional_provisions', 'sources_consistency', 'clarity', 'translation_quality']
$$;

-- ---------------------------------------------------------------- 2. Disposition précise obligatoire
create or replace function content.require_precise_citations() returns trigger language plpgsql as $$
begin
  if new.status::text in ('validated', 'published') and new.status is distinct from old.status then
    if exists (select 1 from content.legal_content_version_sources vs
                where vs.version_id = new.id and length(btrim(vs.pinpoint)) = 0) then
      raise exception 'Validation refusée : chaque source citée doit indiquer la disposition précise (article, paragraphe ou page)'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger legal_content_versions_precise_citations before update of status on content.legal_content_versions
  for each row execute function content.require_precise_citations();

-- ---------------------------------------------------------------- 3. Une fiche périmée ou contestée n'est pas montrée
create or replace function content.version_currently_reliable(p_version uuid, p_content uuid, p_country uuid, p_review_due date)
returns boolean language sql stable security definer set search_path = pg_catalog, content, private as $$
  select (p_review_due is null or p_review_due >= current_date)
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
-- La fonction lit une table privée (alertes) : elle s'exécute avec les droits de son propriétaire et ne renvoie qu'un
-- oui/non. Seuls l'application et le rôle de lecture (via les vues) peuvent l'appeler.
revoke all on function content.version_currently_reliable(uuid, uuid, uuid, date) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'loi_claire_content_reader') then
    execute 'grant execute on function content.version_currently_reliable(uuid, uuid, uuid, date) to loi_claire_content_reader';
  end if;
end $$;

create or replace view content.v_public_versions as
  select v.id, v.content_id, v.language_code, v.version_no, v.translation_of_id, v.status, v.origin, v.title, v.summary,
         v.sections, v.keywords, v.valid_from, v.valid_to, v.verified_at, v.review_due_at, v.author_id, v.validated_by,
         v.validated_at, v.validation_note, v.published_at, v.created_at, v.updated_at, c.country_id, c.category_id, c.slug, c.kind,
         v.legal_issue, v.rights_obligations
    from content.legal_content_versions v
    join content.legal_contents c on c.id = v.content_id
    join content.countries co on co.id = c.country_id
   where v.status = 'published'::content.version_status
     and co.status = 'active'::content.country_status
     and c.archived_at is null
     and v.valid_from <= current_date
     and (v.valid_to is null or v.valid_to > current_date)
     and content.version_currently_reliable(v.id, v.content_id, c.country_id, v.review_due_at);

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
                 where e.content_id = c.id order by e.created_at desc, e.id desc limit 1), false) = false
  and content.version_currently_reliable(v.id, v.content_id, c.country_id, v.review_due_at);
