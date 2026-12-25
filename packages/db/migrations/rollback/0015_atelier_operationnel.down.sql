-- Retour arrière de 0015 (jamais exécuté automatiquement : le chargeur ne lit pas ce dossier).
-- À lancer seulement après sauvegarde vérifiée et accord écrit de la direction. Il s'arrête dès qu'une donnée nouvelle
-- en dépend (organisme soumis, publié ou suspendu ; historique détaillé ; signalement ; date juridique saisie).
do $$
begin
  if exists (select 1 from private.orientation_resource_history) or exists (select 1 from private.knowledge_flags)
     or exists (select 1 from content.orientation_resources where submitted_at is not null or missions is not null or email is not null or postal_address is not null)
     or exists (select 1 from content.knowledge_statements where abrogated_on is not null or is_transitional) then
    raise exception 'Retour arrière refusé : des données saisies dépendent de 0015 (les exporter et décider d''abord)';
  end if;
end $$;
drop trigger legal_content_versions_publication_ck on content.legal_content_versions;
drop function content.version_publication_guard();
drop table private.knowledge_flags;
drop function private.knowledge_flags_guard();
alter table content.knowledge_statements drop constraint knowledge_statements_transitional_ck, drop constraint knowledge_statements_abrogation_ck,
  drop column transitional_note, drop column is_transitional, drop column abrogated_on;
drop view content.v_orientation_resources;
create view content.v_orientation_resources as
select r.id, co.iso2 as country, j.code as jurisdiction, r.kind, r.domains, r.names, r.description, r.official_url, r.phone,
       r.languages, r.cost, r.verified_at::date as verified_on, r.review_due_at
from content.orientation_resources r
join content.countries co on co.id = r.country_id
left join content.jurisdictions j on j.id = r.jurisdiction_id
where r.status = 'verified' and r.review_due_at > current_date and co.status = 'active';
drop table private.orientation_resource_history;
alter table content.orientation_resources
  drop constraint orientation_resources_verified_submitted_ck, drop constraint orientation_resources_submitted_ck,
  drop constraint orientation_resources_suspended_ck, drop constraint orientation_resources_published_ck,
  drop column suspension_reason, drop column suspended_by, drop column suspended_at, drop column published_by, drop column published_at,
  drop column submitted_by, drop column submitted_at, drop column last_edited_by, drop column postal_address, drop column email, drop column missions;
-- Garde de 0014, recopiée à l'identique.
create or replace function content.orientation_resources_guard() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
  juris uuid[];
  changed boolean;
begin
  if tg_op = 'DELETE' then
    raise exception 'Ressource jamais supprimée : la retirer' using errcode = 'insufficient_privilege';
  end if;
  if actor is null then
    raise exception 'Modification refusée : personne non identifiée (lc.actor)' using errcode = 'insufficient_privilege';
  end if;
  if new.jurisdiction_id is not null
     and (select country_id from content.jurisdictions where id = new.jurisdiction_id) is distinct from new.country_id then
    raise exception 'Juridiction d''un autre pays que la ressource' using errcode = 'check_violation';
  end if;
  juris := case when new.jurisdiction_id is null then '{}'::uuid[] else array[new.jurisdiction_id] end;

  if tg_op = 'INSERT' then
    if not private.actor_can(actor, 'sources.manage', new.country_id, juris) then
      raise exception 'Saisie refusée : permission sources.manage requise pour ce pays' using errcode = 'insufficient_privilege';
    end if;
    if new.status <> 'candidate' or new.created_by is distinct from actor or new.verified_by is not null or new.verified_at is not null then
      raise exception 'Une ressource naît candidate, au nom de la personne qui la saisit' using errcode = 'check_violation';
    end if;
    insert into private.orientation_resource_events (resource_id, kind, actor_id) values (new.id, 'created', actor);
    return new;
  end if;

  if old.status = 'withdrawn' then
    raise exception 'Ressource retirée : en saisir une nouvelle' using errcode = 'check_violation';
  end if;
  if (new.country_id, new.created_by, new.created_at) is distinct from (old.country_id, old.created_by, old.created_at) then
    raise exception 'Pays et auteur d''une ressource ne changent pas' using errcode = 'check_violation';
  end if;
  changed := (new.jurisdiction_id, new.kind, new.domains, new.names, new.description, new.official_url, new.phone, new.languages, new.cost)
             is distinct from (old.jurisdiction_id, old.kind, old.domains, old.names, old.description, old.official_url, old.phone, old.languages, old.cost);

  if new.status = 'withdrawn' then
    if changed then
      raise exception 'Retirer une ressource ne modifie pas son contenu' using errcode = 'check_violation';
    end if;
    if not (private.actor_can(actor, 'content.validate', new.country_id, juris) or private.actor_can(actor, 'sources.manage', new.country_id, juris)) then
      raise exception 'Retrait refusé : permission content.validate ou sources.manage requise' using errcode = 'insufficient_privilege';
    end if;
    insert into private.orientation_resource_events (resource_id, kind, actor_id, note)
    values (new.id, 'withdrawn', actor, nullif(current_setting('lc.note', true), ''));
    return new;
  end if;

  if changed then
    -- Toute modification du contenu annule la vérification précédente.
    if not private.actor_can(actor, 'sources.manage', new.country_id, juris) then
      raise exception 'Modification refusée : permission sources.manage requise' using errcode = 'insufficient_privilege';
    end if;
    if new.status = 'verified' and old.status <> 'verified' then
      raise exception 'Modifier et vérifier en même temps est interdit : la vérification porte sur un contenu figé' using errcode = 'check_violation';
    end if;
    new.status := 'candidate';
    new.verified_by := null; new.verified_at := null; new.evidence_url := null; new.review_due_at := null;
    insert into private.orientation_resource_events (resource_id, kind, actor_id) values (new.id, 'edited', actor);
    return new;
  end if;

  if new.status = 'verified' then
    if not private.actor_can(actor, 'content.validate', new.country_id, juris) then
      raise exception 'Vérification refusée : permission content.validate requise pour ce pays' using errcode = 'insufficient_privilege';
    end if;
    if actor = new.created_by then
      raise exception 'Quatre yeux : la personne qui a saisi la ressource ne peut pas la vérifier' using errcode = 'insufficient_privilege';
    end if;
    if new.review_due_at is null or new.review_due_at <= current_date then
      raise exception 'Date de révision future obligatoire' using errcode = 'check_violation';
    end if;
    new.verified_by := actor;
    new.verified_at := now();
    insert into private.orientation_resource_events (resource_id, kind, actor_id, note)
    values (new.id, 'verified', actor, left(new.evidence_url, 1000));
    return new;
  end if;

  -- Retour manuel en candidate (vérification retirée) : même règle que la vérification.
  if new.status = 'candidate' and old.status = 'verified' then
    if not private.actor_can(actor, 'content.validate', new.country_id, juris) then
      raise exception 'Permission content.validate requise' using errcode = 'insufficient_privilege';
    end if;
    new.verified_by := null; new.verified_at := null; new.evidence_url := null; new.review_due_at := null;
    insert into private.orientation_resource_events (resource_id, kind, actor_id, note)
    values (new.id, 'edited', actor, 'vérification retirée');
    return new;
  end if;
  if (new.verified_by, new.verified_at, new.evidence_url, new.review_due_at) is distinct from (old.verified_by, old.verified_at, old.evidence_url, old.review_due_at) then
    raise exception 'Les champs de vérification ne se modifient qu''en vérifiant' using errcode = 'check_violation';
  end if;
  return new;
end $$;
delete from ops.schema_migrations where id = '0015_atelier_operationnel';
