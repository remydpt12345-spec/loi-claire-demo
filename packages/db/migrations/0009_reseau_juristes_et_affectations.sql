-- Lot 5 : réseau de professionnels du droit, vérification humaine des qualifications, affectation du travail éditorial.
-- Migration ADDITIVE uniquement (aucune suppression, aucun changement de type).
--
-- Principes :
--   * une qualification DÉCLARÉE n'est jamais tenue pour vérifiée : seule une autre personne habilitée
--     (permission professionals.verify pour ce pays) peut la vérifier, preuve à l'appui, et chaque contrôle est
--     conservé dans un historique en ajout seul ;
--   * les rôles de relecture et de validation juridiques ne donnent des droits qu'à une personne dont le profil
--     professionnel est vérifié, actif et non expiré dans le pays concerné (vue private.effective_grants) ;
--   * aucune copie de pièce justificative n'est stockée : on enregistre seulement qu'une pièce a été vue, par qui, quand ;
--   * le travail est affecté sur le circuit existant du lot 4 (pas de second circuit) : une affectation ne donne
--     aucun droit en plus, et la personne affectée doit déjà avoir la permission requise ;
--   * tout reste dans le schéma privé : jamais lu par la bibliothèque publique ni par Lawgan.

-- ---------------------------------------------------------------- Rôles : exigence d'un profil vérifié
alter table private.roles add column requires_verified_profile boolean not null default false;

-- ---------------------------------------------------------------- Profils professionnels
create table private.professional_profiles (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references private.users(id) on delete restrict,
  country_id              uuid not null references content.countries(id) on delete restrict,
  first_name              text not null check (length(btrim(first_name)) between 1 and 100),
  last_name               text not null check (length(btrim(last_name)) between 1 and 100),
  -- Fonction exercée dans Loi Claire.
  function                text not null check (function in ('legal_writer', 'legal_reviewer', 'legal_validator', 'editorial_lead', 'jurisdiction_admin')),
  -- Profession déclarée (à vérifier).
  profession              text not null check (profession in ('lawyer', 'notary', 'bailiff', 'magistrate', 'academic', 'in_house_jurist',
                                                              'jurist', 'law_graduate', 'other')),
  declared_qualifications text not null default '' check (length(declared_qualifications) <= 3000),
  register_reference      text not null default '' check (length(register_reference) <= 300),   -- ex. inscription au barreau déclarée
  organisation            text not null default '' check (length(organisation) <= 200),
  specialties             text[] not null default '{}' check (cardinality(specialties) <= 20),
  work_languages          text[] not null default '{}' check (work_languages <@ array['fr', 'nl', 'en', 'de']),
  professional_email      text check (professional_email is null or professional_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  professional_phone      text check (professional_phone is null or professional_phone ~ '^\+?[0-9 ./()-]{6,25}$'),
  verification_status     text not null default 'declared'
                          check (verification_status in ('declared', 'under_review', 'verified', 'rejected', 'expired', 'suspended')),
  verified_by             uuid references private.users(id) on delete restrict,
  verified_at             timestamptz,
  verification_expires_on date,
  last_checked_at         timestamptz,
  account_status          text not null default 'active' check (account_status in ('active', 'paused', 'left')),
  created_by              uuid references private.users(id) on delete restrict,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (user_id, country_id),
  check (verified_by is distinct from user_id),
  check (verification_status <> 'verified' or (verified_by is not null and verified_at is not null and verification_expires_on is not null))
);
create index professional_profiles_country_ix on private.professional_profiles(country_id, verification_status);

create table private.professional_jurisdictions (
  profile_id      uuid not null references private.professional_profiles(id) on delete restrict,
  jurisdiction_id uuid not null references content.jurisdictions(id) on delete restrict,
  added_by        uuid references private.users(id) on delete restrict,
  added_at        timestamptz not null default now(),
  primary key (profile_id, jurisdiction_id)
);

-- Juridictions d'un profil : un administrateur limité à certaines juridictions ne gère que les profils qu'elles couvrent
-- (un profil sans juridiction relève du gestionnaire du pays entier).
create or replace function private.profile_jurisdiction_ids(p_profile uuid) returns uuid[] language sql stable as $$
  select coalesce(array_agg(jurisdiction_id order by jurisdiction_id), '{}') from private.professional_jurisdictions where profile_id = p_profile
$$;

-- Profil vérifié, actif, non expiré, pour ce pays ?
create or replace function private.professional_verified(p_user uuid, p_country uuid) returns boolean language sql stable as $$
  select exists (
    select 1 from private.professional_profiles pp
     where pp.user_id = p_user and pp.country_id = p_country and pp.verification_status = 'verified'
       and pp.account_status = 'active' and pp.verification_expires_on >= current_date)
$$;

-- Attributions effectivement utilisables : + profil professionnel vérifié pour les rôles qui l'exigent.
create or replace view private.effective_grants as
select ur.user_id, rp.permission_key, r.scope, ur.country_id, ur.jurisdiction_id
from private.user_roles ur
join private.users u on u.id = ur.user_id
join private.roles r on r.key = ur.role_key
join private.role_permissions rp on rp.role_key = ur.role_key
where u.status = 'active' and u.email_verified
  and (ur.expires_at is null or ur.expires_at > now())
  and (not r.requires_mfa or u.two_factor_enabled)
  and (not r.requires_verified_profile or private.professional_verified(ur.user_id, ur.country_id));

-- Qui agit sur un profil : la personne elle-même (sa déclaration) ou un gestionnaire du pays.
-- Les champs de vérification ne changent QUE par l'enregistrement d'un contrôle (table ci-dessous).
create or replace function private.professional_profiles_guard() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
  by_verification boolean := coalesce(current_setting('lc.verification_event', true), '') = 'on';
begin
  if actor is null then
    raise exception 'Profil : personne non identifiée (lc.actor)' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'INSERT' then
    if actor <> new.user_id and not private.actor_can(actor, 'professionals.manage', new.country_id, null) then
      raise exception 'Création de profil refusée : seule la personne elle-même ou un gestionnaire du pays' using errcode = 'insufficient_privilege';
    end if;
    -- Une déclaration n'est jamais « vérifiée » à la naissance.
    new.verification_status := 'declared'; new.verified_by := null; new.verified_at := null;
    new.verification_expires_on := null; new.last_checked_at := null;
    new.created_by := actor; new.created_at := now(); new.updated_at := now();
    return new;
  end if;
  if (new.user_id, new.country_id, new.created_by, new.created_at) is distinct from (old.user_id, old.country_id, old.created_by, old.created_at) then
    raise exception 'Identité du profil non modifiable' using errcode = 'check_violation';
  end if;
  if not by_verification then
    if (new.verification_status, new.verified_by, new.verified_at, new.verification_expires_on, new.last_checked_at)
       is distinct from (old.verification_status, old.verified_by, old.verified_at, old.verification_expires_on, old.last_checked_at) then
      raise exception 'La vérification se fait uniquement par un contrôle enregistré (preuve à l''appui)' using errcode = 'insufficient_privilege';
    end if;
    if actor <> old.user_id and not private.actor_can(actor, 'professionals.manage', old.country_id, private.profile_jurisdiction_ids(old.id)) then
      raise exception 'Modification de profil refusée' using errcode = 'insufficient_privilege';
    end if;
    -- Seul un gestionnaire peut suspendre ou réactiver la participation ; la personne peut se retirer.
    if new.account_status <> old.account_status and not private.actor_can(actor, 'professionals.manage', old.country_id, private.profile_jurisdiction_ids(old.id))
       and not (actor = old.user_id and new.account_status = 'left') then
      raise exception 'Changement de statut de participation réservé au gestionnaire' using errcode = 'insufficient_privilege';
    end if;
    -- Une qualification modifiée après vérification doit être revérifiée.
    if old.verification_status = 'verified'
       and (new.profession, new.declared_qualifications, new.register_reference, new.first_name, new.last_name)
           is distinct from (old.profession, old.declared_qualifications, old.register_reference, old.first_name, old.last_name) then
      new.verification_status := 'under_review';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger professional_profiles_guard_tg before insert or update on private.professional_profiles
  for each row execute function private.professional_profiles_guard();
create trigger professional_profiles_no_delete before delete on private.professional_profiles
  for each row execute function private.append_only();

create or replace function private.professional_jurisdictions_guard() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
  p record;
  j_country uuid;
begin
  select * into p from private.professional_profiles where id = coalesce(new.profile_id, old.profile_id);
  if tg_op = 'DELETE' or tg_op = 'UPDATE' then
    raise exception 'Historique conservé : une juridiction ne se retire pas (suspendre le profil si nécessaire)' using errcode = 'check_violation';
  end if;
  -- Qui rattache un profil à une juridiction :
  --   * la personne elle-même, tant que son profil n'est pas vérifié (c'est une déclaration : elle ne donne aucun droit) ;
  --   * un gestionnaire qui couvre toutes les juridictions du profil ET la nouvelle ;
  --   * un profil encore sans juridiction relève du gestionnaire du pays entier : un administrateur limité à une
  --     juridiction ne peut pas « s'approprier » un profil pour le vérifier.
  if actor is null then
    raise exception 'Juridictions d''un professionnel : personne non identifiée' using errcode = 'insufficient_privilege';
  end if;
  if not (
       (actor = p.user_id and p.verification_status in ('declared', 'under_review'))
    or (cardinality(private.profile_jurisdiction_ids(p.id)) > 0
        and private.actor_can(actor, 'professionals.manage', p.country_id, private.profile_jurisdiction_ids(p.id) || new.jurisdiction_id))
    or private.actor_can(actor, 'professionals.manage', p.country_id, null)
  ) then
    raise exception 'Juridictions d''un professionnel : réservé au gestionnaire de ces juridictions' using errcode = 'insufficient_privilege';
  end if;
  select country_id into j_country from content.jurisdictions where id = new.jurisdiction_id;
  if j_country is distinct from p.country_id then
    raise exception 'La juridiction doit appartenir au pays du profil' using errcode = 'check_violation';
  end if;
  new.added_by := actor; new.added_at := now();
  return new;
end $$;
create trigger professional_jurisdictions_guard_tg before insert or update or delete on private.professional_jurisdictions
  for each row execute function private.professional_jurisdictions_guard();

-- ---------------------------------------------------------------- Pièces vues (aucune copie conservée)
create table private.professional_documents (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references private.professional_profiles(id) on delete restrict,
  kind        text not null check (kind in ('identity', 'diploma', 'bar_register', 'notary_register', 'bailiff_register',
                                             'employer_attestation', 'appointment_act', 'other')),
  description text not null default '' check (length(description) <= 500),
  seen_by     uuid not null references private.users(id) on delete restrict,
  outcome     text not null check (outcome in ('conform', 'not_conform', 'illegible', 'expired')),
  -- Minimisation (RGPD) : la pièce est consultée puis rendue ; Loi Claire n'en garde aucune copie.
  copy_kept   boolean not null default false check (not copy_kept),
  seen_at     timestamptz not null default now()
);
create index professional_documents_profile_ix on private.professional_documents(profile_id, seen_at);

-- ---------------------------------------------------------------- Historique des contrôles (ajout seul)
create table private.professional_verification_events (
  id                 uuid primary key default gen_random_uuid(),
  profile_id         uuid not null references private.professional_profiles(id) on delete restrict,
  checked_by         uuid not null references private.users(id) on delete restrict,
  action             text not null check (action in ('start_review', 'verify', 'reject', 'suspend', 'expire', 'note')),
  -- Preuve : registre officiel consulté (ex. tableau de l'Ordre), pièce vue, attestation…
  evidence_kind      text check (evidence_kind is null or evidence_kind in ('official_register', 'document_seen', 'employer_attestation', 'other')),
  evidence_reference text not null default '' check (length(evidence_reference) <= 500),
  register_url       text check (register_url is null or register_url ~ '^https://'),
  valid_until        date,
  comment            text not null default '' check (length(comment) <= 2000),
  created_at         timestamptz not null default now(),
  check (action <> 'verify' or (evidence_kind is not null and length(btrim(evidence_reference)) >= 10 and valid_until is not null)),
  check (action not in ('reject', 'suspend') or length(btrim(comment)) >= 5)
);
create index professional_verification_events_profile_ix on private.professional_verification_events(profile_id, created_at);

create or replace function private.professional_documents_check() returns trigger language plpgsql as $$
declare p record;
begin
  select * into p from private.professional_profiles where id = new.profile_id;
  if new.seen_by is distinct from content.current_actor() then
    raise exception 'La pièce est enregistrée au nom de la personne connectée' using errcode = 'insufficient_privilege';
  end if;
  if new.seen_by = p.user_id then
    raise exception 'Personne ne contrôle ses propres pièces' using errcode = 'check_violation';
  end if;
  if not private.actor_can(new.seen_by, 'professionals.verify', p.country_id, private.profile_jurisdiction_ids(p.id)) then
    raise exception 'Contrôle de pièce refusé : permission professionals.verify requise pour ce pays' using errcode = 'insufficient_privilege';
  end if;
  new.seen_at := now();
  return new;
end $$;
create trigger professional_documents_check_tg before insert on private.professional_documents
  for each row execute function private.professional_documents_check();
create trigger professional_documents_append_only before update or delete on private.professional_documents
  for each row execute function private.append_only();

create or replace function private.professional_verification_check() returns trigger language plpgsql as $$
declare p record;
begin
  select * into p from private.professional_profiles where id = new.profile_id;
  if new.checked_by is distinct from content.current_actor() then
    raise exception 'Le contrôle est enregistré au nom de la personne connectée' using errcode = 'insufficient_privilege';
  end if;
  if new.checked_by = p.user_id then
    raise exception 'Personne ne vérifie ses propres qualifications' using errcode = 'check_violation';
  end if;
  if not private.actor_can(new.checked_by, 'professionals.verify', p.country_id, private.profile_jurisdiction_ids(p.id)) then
    raise exception 'Vérification refusée : permission professionals.verify requise pour ce pays' using errcode = 'insufficient_privilege';
  end if;
  if new.action = 'verify' then
    if new.valid_until <= current_date or new.valid_until > current_date + interval '3 years' then
      raise exception 'Une vérification vaut au plus trois ans (date de fin dans le futur)' using errcode = 'check_violation';
    end if;
    if p.account_status <> 'active' then
      raise exception 'Profil non actif : vérification impossible' using errcode = 'check_violation';
    end if;
  end if;
  new.created_at := now();
  return new;
end $$;
create trigger professional_verification_check_tg before insert on private.professional_verification_events
  for each row execute function private.professional_verification_check();
create trigger professional_verification_append_only before update or delete on private.professional_verification_events
  for each row execute function private.append_only();

-- Le contrôle met le profil à jour (seul chemin autorisé pour les champs de vérification).
create or replace function private.professional_verification_apply() returns trigger language plpgsql as $$
begin
  perform set_config('lc.verification_event', 'on', true);
  update private.professional_profiles set
    verification_status = case new.action
      when 'start_review' then 'under_review' when 'verify' then 'verified' when 'reject' then 'rejected'
      when 'suspend' then 'suspended' when 'expire' then 'expired' else verification_status end,
    verified_by = case when new.action = 'verify' then new.checked_by else verified_by end,
    verified_at = case when new.action = 'verify' then now() else verified_at end,
    verification_expires_on = case when new.action = 'verify' then new.valid_until else verification_expires_on end,
    last_checked_at = case when new.action = 'note' then last_checked_at else now() end
  where id = new.profile_id;
  perform set_config('lc.verification_event', '', true);
  return null;
end $$;
create trigger professional_verification_apply_tg after insert on private.professional_verification_events
  for each row execute function private.professional_verification_apply();

-- ---------------------------------------------------------------- Affectations du travail éditorial
create table private.editorial_assignments (
  id           uuid primary key default gen_random_uuid(),
  content_id   uuid not null references content.legal_contents(id) on delete restrict,
  version_id   uuid references content.legal_content_versions(id) on delete restrict,
  kind         text not null check (kind in ('writing', 'source_check', 'legal_review', 'legal_validation', 'translation')),
  assignee_id  uuid not null references private.users(id) on delete restrict,
  assigned_by  uuid not null references private.users(id) on delete restrict,
  priority     smallint not null default 2 check (priority between 1 and 3),
  due_on       date,
  status       text not null default 'open' check (status in ('open', 'in_progress', 'done', 'cancelled', 'reassigned')),
  instructions text not null default '' check (length(instructions) <= 2000),
  replaces_id  uuid references private.editorial_assignments(id) on delete restrict,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  closed_at    timestamptz,
  check (kind in ('writing', 'translation') or version_id is not null)   -- une relecture vise une version précise
);
create index editorial_assignments_assignee_ix on private.editorial_assignments(assignee_id, status, due_on);
create index editorial_assignments_content_ix on private.editorial_assignments(content_id, status);
create unique index editorial_assignments_one_open_ux on private.editorial_assignments(content_id, coalesce(version_id, '00000000-0000-0000-0000-000000000000'::uuid), kind)
  where status in ('open', 'in_progress');

create table private.assignment_events (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references private.editorial_assignments(id) on delete restrict,
  actor_id      uuid references private.users(id) on delete restrict,   -- null = clôture automatique par le circuit
  action        text not null check (action in ('created', 'started', 'done', 'cancelled', 'reassigned', 'priority', 'due_date', 'auto_done')),
  detail        jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  created_at    timestamptz not null default now()
);
create index assignment_events_assignment_ix on private.assignment_events(assignment_id, created_at);
create trigger assignment_events_append_only before update or delete on private.assignment_events
  for each row execute function private.append_only();

-- Permission exigée de la personne affectée, selon le travail.
create or replace function private.assignment_permission(p_kind text) returns text language sql immutable as $$
  select case p_kind when 'legal_validation' then 'content.validate' when 'source_check' then 'content.review'
                     when 'legal_review' then 'content.review' else 'content.edit' end
$$;

create or replace function private.editorial_assignments_guard() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
  auto boolean := coalesce(current_setting('lc.assignment_auto', true), '') = 'on';
  v record;
  manager boolean;
begin
  if tg_op = 'DELETE' then
    raise exception 'Une affectation ne s''efface pas (l''annuler)' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' then
    if actor is null or new.assigned_by is distinct from actor then
      raise exception 'L''affectation est enregistrée au nom de la personne connectée' using errcode = 'insufficient_privilege';
    end if;
    if not private.actor_can_content(actor, 'assignments.manage', new.content_id) then
      raise exception 'Affectation refusée : permission assignments.manage requise pour ce pays et ces juridictions' using errcode = 'insufficient_privilege';
    end if;
    -- La personne affectée doit déjà détenir la permission (profil vérifié compris) sur ce pays et ces juridictions.
    if not private.actor_can_content(new.assignee_id, private.assignment_permission(new.kind), new.content_id) then
      raise exception 'Cette personne n''a pas la permission % pour ce pays et ces juridictions (ou son profil n''est pas vérifié)',
        private.assignment_permission(new.kind) using errcode = 'check_violation';
    end if;
    if new.version_id is not null then
      select ve.content_id, ve.author_id, ve.status::text as status into v from content.legal_content_versions ve where ve.id = new.version_id;
      if v.content_id <> new.content_id then
        raise exception 'La version n''appartient pas à cette fiche' using errcode = 'check_violation';
      end if;
      -- Quatre yeux : on n'affecte jamais la relecture ou la validation d'une version à son auteur.
      if new.kind in ('source_check', 'legal_review', 'legal_validation') and new.assignee_id = v.author_id then
        raise exception 'Quatre yeux : l''auteur ne peut pas relire ni valider sa propre version' using errcode = 'check_violation';
      end if;
      if v.status in ('published', 'archived', 'to_revalidate') and new.kind <> 'writing' then
        raise exception 'Version figée (statut %) : affecter plutôt une nouvelle version', v.status using errcode = 'check_violation';
      end if;
    end if;
    if new.due_on is not null and new.due_on < current_date then
      raise exception 'L''échéance ne peut pas être dans le passé' using errcode = 'check_violation';
    end if;
    new.status := 'open'; new.created_at := now(); new.updated_at := now(); new.closed_at := null;
    return new;
  end if;

  -- Modification
  if (new.content_id, new.version_id, new.kind, new.assignee_id, new.assigned_by, new.replaces_id, new.created_at, new.instructions)
     is distinct from (old.content_id, old.version_id, old.kind, old.assignee_id, old.assigned_by, old.replaces_id, old.created_at, old.instructions) then
    raise exception 'Une affectation ne change pas de personne ni d''objet : réaffecter crée une nouvelle affectation' using errcode = 'check_violation';
  end if;
  if old.status in ('done', 'cancelled', 'reassigned') then
    raise exception 'Affectation close' using errcode = 'check_violation';
  end if;
  if auto then
    if new.status <> 'done' or (new.priority, new.due_on) is distinct from (old.priority, old.due_on) then
      raise exception 'Clôture automatique invalide' using errcode = 'check_violation';
    end if;
  else
    if actor is null then
      raise exception 'Affectation : personne non identifiée (lc.actor)' using errcode = 'insufficient_privilege';
    end if;
    manager := private.actor_can_content(actor, 'assignments.manage', old.content_id);
    if (new.priority, new.due_on) is distinct from (old.priority, old.due_on) and not manager then
      raise exception 'Priorité et échéance : réservées à la personne qui organise le travail' using errcode = 'insufficient_privilege';
    end if;
    if new.status <> old.status then
      if new.status in ('in_progress', 'done') and actor <> old.assignee_id and not manager then
        raise exception 'Seule la personne affectée (ou l''organisateur) fait avancer l''affectation' using errcode = 'insufficient_privilege';
      end if;
      if new.status in ('cancelled', 'reassigned') and not manager then
        raise exception 'Annuler ou réaffecter : réservé à la personne qui organise le travail' using errcode = 'insufficient_privilege';
      end if;
      if new.status = 'open' then
        raise exception 'Une affectation ne revient pas à « ouverte »' using errcode = 'check_violation';
      end if;
    end if;
  end if;
  new.updated_at := now();
  if new.status in ('done', 'cancelled', 'reassigned') then new.closed_at := now(); end if;
  return new;
end $$;
create trigger editorial_assignments_guard_tg before insert or update or delete on private.editorial_assignments
  for each row execute function private.editorial_assignments_guard();

create or replace function private.editorial_assignments_log() returns trigger language plpgsql as $$
declare auto boolean := coalesce(current_setting('lc.assignment_auto', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    insert into private.assignment_events (assignment_id, actor_id, action, detail)
    values (new.id, new.assigned_by, 'created', jsonb_build_object('kind', new.kind, 'priority', new.priority, 'due_on', new.due_on, 'replaces', new.replaces_id));
    return null;
  end if;
  if new.status <> old.status then
    insert into private.assignment_events (assignment_id, actor_id, action)
    values (new.id, case when auto then null else content.current_actor() end,
            case when auto then 'auto_done' when new.status = 'in_progress' then 'started' else new.status end);
  end if;
  if new.priority <> old.priority then
    insert into private.assignment_events (assignment_id, actor_id, action, detail)
    values (new.id, content.current_actor(), 'priority', jsonb_build_object('from', old.priority, 'to', new.priority));
  end if;
  if new.due_on is distinct from old.due_on then
    insert into private.assignment_events (assignment_id, actor_id, action, detail)
    values (new.id, content.current_actor(), 'due_date', jsonb_build_object('from', old.due_on, 'to', new.due_on));
  end if;
  return null;
end $$;
create trigger editorial_assignments_log_tg after insert or update on private.editorial_assignments
  for each row execute function private.editorial_assignments_log();

-- Clôture automatique quand le circuit du lot 4 avance : une relecture enregistrée clôt l'affectation correspondante
-- de cette personne ; une version soumise aux vérifications clôt les affectations de rédaction de la fiche.
create or replace function private.assignments_close_on_review() returns trigger language plpgsql as $$
begin
  perform set_config('lc.assignment_auto', 'on', true);
  update private.editorial_assignments set status = 'done'
   where version_id = new.version_id and kind = new.kind and assignee_id = new.reviewer_id and status in ('open', 'in_progress');
  perform set_config('lc.assignment_auto', '', true);
  return null;
end $$;
create trigger assignments_close_on_review_tg after insert on private.editorial_reviews
  for each row execute function private.assignments_close_on_review();

create or replace function private.assignments_close_on_submit() returns trigger language plpgsql as $$
begin
  if new.status::text = 'source_check' and old.status::text in ('draft', 'writing') then
    perform set_config('lc.assignment_auto', 'on', true);
    update private.editorial_assignments set status = 'done'
     where content_id = new.content_id and kind in ('writing', 'translation') and status in ('open', 'in_progress')
       and (version_id is null or version_id = new.id) and assignee_id = new.author_id;
    perform set_config('lc.assignment_auto', '', true);
  end if;
  return null;
end $$;
create trigger assignments_close_on_submit_tg after update of status on content.legal_content_versions
  for each row execute function private.assignments_close_on_submit();
