-- Retour arrière de 0013 (jamais exécuté automatiquement : le chargeur ne lit pas ce dossier).
-- À lancer seulement après sauvegarde vérifiée, accord écrit de la direction, et si AUCUNE donnée nouvelle n'en dépend.
-- Il ne supprime jamais une donnée existante : il s'arrête s'il en trouve.
do $$
begin
  if exists (select 1 from content.knowledge_statements) or exists (select 1 from content.content_relations) then
    raise exception 'Retour arrière refusé : des affirmations ou des relations ont été enregistrées (les exporter et décider d''abord)';
  end if;
end $$;
drop view content.v_lawgan_relations;
drop view content.v_lawgan_statement_citations;
drop view content.v_lawgan_statements;
drop trigger legal_content_versions_knowledge_ck on content.legal_content_versions;
drop table content.content_relations;
drop table content.knowledge_deadlines;
drop table content.knowledge_statement_sources;
drop table content.knowledge_statements;
drop function content.content_relations_guard();
drop function content.knowledge_validation_check();
drop function content.knowledge_deadlines_guard();
drop function content.knowledge_statement_sources_guard();
drop function content.knowledge_statements_guard();
drop function content.knowledge_write_guard(uuid);
delete from ops.schema_migrations where id = '0013_modele_de_connaissances';
