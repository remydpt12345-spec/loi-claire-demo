-- Retour arrière de 0012 (jamais exécuté automatiquement : le chargeur ne lit pas ce dossier).
-- À lancer seulement après sauvegarde vérifiée, accord écrit de la direction, et si AUCUNE donnée nouvelle n'en dépend.
-- Il ne supprime jamais une donnée existante : il s'arrête s'il en trouve.
do $$
begin
  if exists (select 1 from private.professional_credentials) or exists (select 1 from private.professional_credential_events) then
    raise exception 'Retour arrière refusé : des qualifications ont été enregistrées (les exporter et décider d''abord)';
  end if;
  if exists (select 1 from private.professional_profiles where profession in ('mediator', 'expert')) then
    raise exception 'Retour arrière refusé : des profils utilisent les professions mediator ou expert';
  end if;
end $$;
drop view private.v_professional_credentials;
drop table private.professional_credential_events;
drop table private.professional_credentials;
drop function private.professional_credential_event_apply();
drop function private.professional_credential_event_check();
drop function private.professional_credentials_guard();
alter table private.professional_profiles drop constraint professional_profiles_profession_check;
alter table private.professional_profiles add constraint professional_profiles_profession_check
  check (profession in ('lawyer', 'notary', 'bailiff', 'magistrate', 'academic', 'in_house_jurist', 'jurist', 'law_graduate', 'other'));
delete from ops.schema_migrations where id = '0012_mediateurs_et_experts';
