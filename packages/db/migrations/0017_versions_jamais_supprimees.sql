-- 0017 — Une version relue ne disparaît jamais (migration additive : aucune donnée modifiée).
-- Constat de l'audit de clôture du 2/5 : la suppression d'une version validée, publiée, archivée ou à revalider
-- n'était empêchée que par accident (clés étrangères du journal ou d'une traduction). Elle est désormais refusée
-- explicitement par la base, quel que soit le chemin (application, script, accès direct). On retire une version
-- (archivage, retrait pour révision) ; on ne la supprime pas. Les brouillons restent supprimables.
create or replace function content.forbid_reviewed_version_delete() returns trigger
language plpgsql as $$
begin
  if old.status in ('validated', 'published', 'archived', 'to_revalidate') then
    raise exception 'Suppression refusée : une version % se retire ou s''archive, elle ne se supprime jamais', old.status
      using errcode = 'P0001';
  end if;
  return old;
end $$;

create trigger legal_content_versions_never_deleted
  before delete on content.legal_content_versions
  for each row execute function content.forbid_reviewed_version_delete();
