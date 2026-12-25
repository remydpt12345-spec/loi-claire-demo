-- Retour arrière de 0018 (jamais exécuté automatiquement : le chargeur ne lit pas ce dossier).
-- À lancer seulement après sauvegarde vérifiée et accord écrit de la direction. Il s'arrête dès qu'une donnée nouvelle en dépend.
-- Attention : l'empreinte d'une version qui a des règles structurées redevient l'ancienne ; ses relectures en cours sont à refaire.
do $$
begin
  if exists (select 1 from content.legal_source_provisions) or exists (select 1 from content.legal_amendments)
     or exists (select 1 from private.editorial_observations) or exists (select 1 from private.editorial_policies)
     or exists (select 1 from content.content_suspensions)
     or exists (select 1 from private.editorial_reviews where reservations <> '')
     or exists (select 1 from content.knowledge_statements where translated_from_id is not null)
     or exists (select 1 from content.legal_sources where issuing_authority <> '' or act_date is not null or official_identifier <> '') then
    raise exception 'Retour arrière refusé : des données saisies dépendent de 0018 (les exporter et décider d''abord)';
  end if;
end $$;
drop trigger legal_content_versions_independence on content.legal_content_versions;
drop function content.version_independence();
drop view private.v_professional_titles;
drop trigger professional_profiles_languages_tg on private.professional_profiles;
drop function private.profile_languages_recheck();
drop trigger professional_verification_protected_title on private.professional_verification_events;
drop function private.protected_title_check();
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
drop table content.content_suspensions;
drop function content.content_suspensions_check();
drop function content.content_suspended(uuid);
drop function content.translation_gaps(uuid);
drop index content.knowledge_statements_translated_ux;
alter table content.knowledge_statements drop column translated_from_id;
drop trigger editorial_reviews_snapshot_dossier on private.editorial_reviews;
drop function private.editorial_review_snapshot_dossier();
drop trigger citation_checks_independence on private.citation_checks;
drop function private.citation_check_independence();
drop trigger editorial_reviews_competence on private.editorial_reviews;
drop function private.editorial_review_competence();
alter table private.editorial_reviews drop column reservations;
drop table private.editorial_observations;
drop function private.editorial_observations_guard();
drop function private.policy_enabled(text);
drop table private.editorial_policies;
drop function private.editorial_policies_check();
drop function private.version_contributors(uuid);
drop function private.refresh_amendment_alerts(date);
drop view private.v_amendment_impacts;
drop table private.amendment_reviews;
drop function private.amendment_review_check();
drop table content.legal_amendment_targets;
drop function content.amendment_targets_guard();
drop table content.legal_amendments;
drop function content.amendments_guard();
drop function content.provision_at(uuid, text, date);
drop table content.legal_source_provisions;
drop function content.provisions_guard();
drop function private.source_juris(uuid);
drop function content.pinpoint_matches(text, text);
drop function content.normalize_legal_text(text);
alter table content.legal_sources drop column issuing_authority, drop column act_date, drop column official_identifier;
delete from ops.schema_migrations where id = '0018_dispositif_juridique';
