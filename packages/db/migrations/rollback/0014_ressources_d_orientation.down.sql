-- Retour arrière de 0014 (jamais exécuté automatiquement : le chargeur ne lit pas ce dossier).
-- À lancer seulement après sauvegarde vérifiée, accord écrit de la direction, et si AUCUNE donnée nouvelle n'en dépend.
-- Il ne supprime jamais une donnée existante : il s'arrête s'il en trouve.
do $$
begin
  if exists (select 1 from content.orientation_resources) then
    raise exception 'Retour arrière refusé : des ressources d''orientation ont été saisies (les exporter et décider d''abord)';
  end if;
end $$;
drop view content.v_orientation_resources;
drop table private.orientation_resource_events;
drop table content.orientation_resources;
drop function content.orientation_resources_guard();
delete from ops.schema_migrations where id = '0014_ressources_d_orientation';
