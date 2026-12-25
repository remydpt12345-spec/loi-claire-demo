-- 0014 · Préorientation : registre des ressources d'orientation (aide juridique, médiation, services publics…).
--
-- Migration ADDITIVE : uniquement des créations. Aucune ligne existante n'est modifiée ni supprimée.
-- Retour arrière : migrations/rollback/0014_ressources_d_orientation.down.sql.
--
-- Principes (mandat : « ne jamais inventer un professionnel ou une disponibilité ») :
--   * une ressource est un ORGANISME ou un SERVICE (jamais une personne), décrit à partir de sa page officielle ;
--   * elle naît « candidate » et n'est JAMAIS affichée dans cet état ;
--   * elle devient « vérifiée » seulement par une AUTRE personne que celle qui l'a saisie, habilitée à valider
--     (content.validate) pour ce pays, avec la page officielle consultée et une date de révision ;
--   * toute modification du contenu (nom, adresse web, téléphone…) la remet en « candidate » : une vérification
--     ne couvre que ce qui a été vérifié ;
--   * aucune disponibilité, aucun horaire, aucun délai de réponse n'est enregistré : on ne promet rien ;
--   * date de révision dépassée : la ressource disparaît de l'affichage jusqu'à une nouvelle vérification ;
--   * jamais supprimée : retirée, avec l'historique en ajout seul.

create table content.orientation_resources (
  id              uuid primary key default gen_random_uuid(),
  country_id      uuid not null references content.countries(id) on delete restrict,
  jurisdiction_id uuid references content.jurisdictions(id) on delete restrict,   -- vide : tout le pays
  -- legal_aid_first_line : aide juridique de première ligne · legal_aid_second_line : aide juridique de deuxième ligne ·
  -- mediation : service de médiation · ombudsman : médiateur institutionnel · consumer_service : service aux consommateurs ·
  -- public_service : service public d'information · helpline : ligne d'écoute · court_service : greffe, accueil d'un tribunal
  kind            text not null check (kind in ('legal_aid_first_line', 'legal_aid_second_line', 'mediation', 'ombudsman',
                    'consumer_service', 'public_service', 'helpline', 'court_service', 'other')),
  -- Domaines couverts (catégories de fiches) ; vide = généraliste.
  domains         text[] not null default '{}' check (array_position(domains, null) is null and domains <@ array[
                    'logement', 'travail', 'famille', 'consommation', 'dettes', 'justice', 'administration', 'assurances',
                    'immobilier', 'circulation', 'succession', 'entreprise']::text[]),
  names           jsonb not null check (content.is_i18n_label(names)),
  description     jsonb check (description is null or content.is_i18n_label(description)),
  official_url    text not null check (official_url ~ '^https://[^\s]+$' and length(official_url) <= 500),
  phone           text check (phone is null or phone ~ '^\+?[0-9][0-9 ./-]{2,28}$'),
  languages       text[] not null default '{}' check (array_position(languages, null) is null and languages <@ array['fr', 'nl', 'de', 'en']::text[]),
  -- Gratuité, telle qu'indiquée par la page officielle (« sous conditions » pour l'aide juridique soumise à revenus).
  cost            text not null default 'unknown' check (cost in ('free', 'conditional', 'paid', 'unknown')),
  status          text not null default 'candidate' check (status in ('candidate', 'verified', 'withdrawn')),
  evidence_url    text check (evidence_url is null or (evidence_url ~ '^https://[^\s]+$' and length(evidence_url) <= 500)),
  verified_by     uuid references private.users(id) on delete restrict,
  verified_at     timestamptz,
  review_due_at   date,
  created_by      uuid not null references private.users(id) on delete restrict,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint orientation_resources_verified_ck check (
    status <> 'verified' or (verified_by is not null and verified_at is not null and evidence_url is not null and review_due_at is not null)),
  constraint orientation_resources_four_eyes_ck check (verified_by is null or verified_by <> created_by),
  constraint orientation_resources_review_ck check (review_due_at is null or review_due_at <= (verified_at::date + 400))
);
create index orientation_resources_country_ix on content.orientation_resources(country_id, status);
create trigger orientation_resources_touch before update on content.orientation_resources
  for each row execute function content.touch_updated_at();

create table private.orientation_resource_events (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  resource_id uuid not null,   -- sans clé étrangère : écrit avant la ligne (déclencheur « before »), comme editorial_events
  kind        text not null check (kind in ('created', 'edited', 'verified', 'withdrawn')),
  actor_id    uuid not null,
  note        text check (note is null or length(note) <= 1000)
);
create index orientation_resource_events_ix on private.orientation_resource_events(resource_id, at);
create trigger orientation_resource_events_append_only before update or delete on private.orientation_resource_events
  for each row execute function private.append_only();
create trigger orientation_resource_events_no_truncate before truncate on private.orientation_resource_events
  for each statement execute function private.append_only();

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
create trigger orientation_resources_guard before insert or update or delete on content.orientation_resources
  for each row execute function content.orientation_resources_guard();
create trigger orientation_resources_no_truncate before truncate on content.orientation_resources
  for each statement execute function private.append_only();

-- Vue publique : ressources vérifiées, révision non dépassée, pays actif. Ni auteur ni vérificateur exposés.
create or replace view content.v_orientation_resources as
select r.id, co.iso2 as country, j.code as jurisdiction, r.kind, r.domains, r.names, r.description, r.official_url, r.phone,
       r.languages, r.cost, r.verified_at::date as verified_on, r.review_due_at
from content.orientation_resources r
join content.countries co on co.id = r.country_id
left join content.jurisdictions j on j.id = r.jurisdiction_id
where r.status = 'verified' and r.review_due_at > current_date and co.status = 'active';

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'loi_claire_content_reader') then
    execute 'revoke all on content.orientation_resources from loi_claire_content_reader';
    execute 'grant select on content.v_orientation_resources to loi_claire_content_reader';
  end if;
end $$;
