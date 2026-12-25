-- destructive-approved-by: direction générale Loi Claire (2026-12-12)
-- 0012 · Médiateurs et experts : qualifications reconnues, vérifiables, avec historique.
--
-- Accord écrit de la direction (mandat de continuation après audit, 2026-12-12) pour UNE seule instruction signalée
-- par le garde-fou : le remplacement de la contrainte qui liste les professions. Elle est ÉLARGIE (deux valeurs en
-- plus) : aucune ligne n'est modifiée ni supprimée, toutes les anciennes valeurs restent valides.
-- Retour arrière possible : migrations/rollback/0012_mediateurs_et_experts.down.sql (refuse de s'exécuter si des
-- données nouvelles en dépendent).
--
-- Principes :
--   * « médiateur » et « expert » sont des PROFESSIONS DÉCLARÉES, jamais des titres vérifiés en soi ;
--   * une qualification reconnue (agrément, inscription au registre) est un enregistrement distinct, déclaré par la
--     personne, et ne devient « vérifié » que par le contrôle d'une AUTRE personne habilitée (professionals.verify),
--     preuve à l'appui, dans un historique en ajout seul ;
--   * « médiateur agréé » vérifié = contrôle de la liste de la Commission fédérale de médiation ;
--     « expert judiciaire » vérifié = contrôle du Registre national des experts judiciaires (SPF Justice) ;
--     dans les deux cas : registre officiel consulté, référence d'inscription, date de validité ;
--   * un expert privé ou conseiller technique ne peut JAMAIS porter la mention d'un registre officiel ;
--   * aucune copie de pièce : on enregistre qu'une preuve a été consultée, par qui, quand.

-- ---------------------------------------------------------------- 1. Professions déclarées (élargissement)
alter table private.professional_profiles drop constraint professional_profiles_profession_check;
alter table private.professional_profiles add constraint professional_profiles_profession_check
  check (profession in ('lawyer', 'notary', 'bailiff', 'magistrate', 'academic', 'in_house_jurist',
                        'jurist', 'law_graduate', 'mediator', 'expert', 'other'));

-- ---------------------------------------------------------------- 2. Qualifications reconnues
create table private.professional_credentials (
  id                 uuid primary key default gen_random_uuid(),
  profile_id         uuid not null references private.professional_profiles(id) on delete restrict,
  -- mediator : médiation (agréée ou non) · judicial_expert : expert judiciaire · private_expert : expert privé / conseiller technique
  kind               text not null check (kind in ('mediator', 'judicial_expert', 'private_expert')),
  -- Organisme de reconnaissance revendiqué.
  recognition_body   text not null check (recognition_body in ('federal_mediation_commission', 'national_register_judicial_experts', 'other', 'none')),
  specialty          text not null default '' check (length(specialty) <= 200),
  jurisdiction_id    uuid references content.jurisdictions(id) on delete restrict,   -- territoire (facultatif)
  territory_note     text not null default '' check (length(territory_note) <= 200),
  register_reference text not null default '' check (length(register_reference) <= 300), -- numéro d'agrément ou d'inscription déclaré
  declared_note      text not null default '' check (length(declared_note) <= 2000),     -- formation, activité déclarées
  status             text not null default 'declared'
                     check (status in ('declared', 'under_review', 'verified', 'to_confirm', 'expired', 'rejected', 'suspended')),
  evidence_kind      text check (evidence_kind is null or evidence_kind in ('official_register', 'document_seen', 'other')),
  evidence_reference text not null default '' check (length(evidence_reference) <= 500),
  verified_by        uuid references private.users(id) on delete restrict,
  verified_at        timestamptz,
  valid_until        date,
  last_checked_at    timestamptz,
  created_by         uuid not null references private.users(id) on delete restrict,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- Cohérence de l'organisme avec le type : l'agrément de médiateur n'est délivré que par la Commission fédérale ;
  -- le registre national ne concerne que les experts judiciaires ; un expert privé ne s'en réclame jamais.
  constraint credentials_body_ck check (
    (kind = 'mediator' and recognition_body in ('federal_mediation_commission', 'other', 'none'))
    or (kind = 'judicial_expert' and recognition_body = 'national_register_judicial_experts')
    or (kind = 'private_expert' and recognition_body in ('other', 'none'))),
  constraint credentials_verified_ck check (
    status <> 'verified' or (verified_by is not null and verified_at is not null and valid_until is not null and evidence_kind is not null)),
  -- Agrément ou inscription « vérifiés » : seulement sur registre officiel consulté, avec référence d'inscription.
  constraint credentials_register_ck check (
    status <> 'verified' or recognition_body not in ('federal_mediation_commission', 'national_register_judicial_experts')
    or (evidence_kind = 'official_register' and length(btrim(register_reference)) > 0))
);
create index professional_credentials_profile_ix on private.professional_credentials(profile_id, kind);

create table private.professional_credential_events (
  id                 uuid primary key default gen_random_uuid(),
  credential_id      uuid not null references private.professional_credentials(id) on delete restrict,
  checked_by         uuid not null references private.users(id) on delete restrict,
  action             text not null check (action in ('start_review', 'verify', 'to_confirm', 'reject', 'suspend', 'expire', 'note')),
  evidence_kind      text check (evidence_kind is null or evidence_kind in ('official_register', 'document_seen', 'other')),
  evidence_reference text not null default '' check (length(evidence_reference) <= 500),
  register_url       text check (register_url is null or register_url ~ '^https://'),
  valid_until        date,
  comment            text not null default '' check (length(comment) <= 2000),
  created_at         timestamptz not null default now(),
  check (action <> 'verify' or (evidence_kind is not null and length(btrim(evidence_reference)) >= 10 and valid_until is not null)),
  check (action not in ('reject', 'suspend', 'to_confirm') or length(btrim(comment)) >= 5)
);
create index professional_credential_events_ix on private.professional_credential_events(credential_id, created_at);

-- Garde : déclaration par la personne ou un gestionnaire ; champs de vérification modifiables SEULEMENT par un contrôle.
create or replace function private.professional_credentials_guard() returns trigger language plpgsql as $$
declare
  actor uuid := content.current_actor();
  p record;
  by_event boolean := coalesce(current_setting('lc.credential_event', true), '') = 'on';
begin
  if actor is null then
    raise exception 'Qualification : personne non identifiée (lc.actor)' using errcode = 'insufficient_privilege';
  end if;
  select * into p from private.professional_profiles where id = coalesce(new.profile_id, old.profile_id);
  if tg_op = 'INSERT' then
    if actor <> p.user_id and not private.actor_can(actor, 'professionals.manage', p.country_id, private.profile_jurisdiction_ids(p.id)) then
      raise exception 'Qualification : seule la personne elle-même ou un gestionnaire du pays la déclare' using errcode = 'insufficient_privilege';
    end if;
    new.status := 'declared'; new.evidence_kind := null; new.evidence_reference := ''; new.verified_by := null;
    new.verified_at := null; new.valid_until := null; new.last_checked_at := null;
    new.created_by := actor; new.created_at := now(); new.updated_at := now();
    return new;
  end if;
  if (new.profile_id, new.kind, new.created_by, new.created_at) is distinct from (old.profile_id, old.kind, old.created_by, old.created_at) then
    raise exception 'Type et titulaire d''une qualification non modifiables (en déclarer une nouvelle)' using errcode = 'check_violation';
  end if;
  if not by_event then
    if (new.status, new.evidence_kind, new.evidence_reference, new.verified_by, new.verified_at, new.valid_until, new.last_checked_at)
       is distinct from (old.status, old.evidence_kind, old.evidence_reference, old.verified_by, old.verified_at, old.valid_until, old.last_checked_at) then
      raise exception 'La vérification d''une qualification se fait uniquement par un contrôle enregistré' using errcode = 'insufficient_privilege';
    end if;
    if actor <> p.user_id and not private.actor_can(actor, 'professionals.manage', p.country_id, private.profile_jurisdiction_ids(p.id)) then
      raise exception 'Modification de qualification refusée' using errcode = 'insufficient_privilege';
    end if;
    -- Une déclaration modifiée après vérification redevient à contrôler.
    if old.status = 'verified' and (new.recognition_body, new.register_reference, new.specialty, new.jurisdiction_id)
       is distinct from (old.recognition_body, old.register_reference, old.specialty, old.jurisdiction_id) then
      new.status := 'under_review';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger professional_credentials_guard_tg before insert or update on private.professional_credentials
  for each row execute function private.professional_credentials_guard();
create trigger professional_credentials_no_delete before delete on private.professional_credentials
  for each row execute function private.append_only();

create or replace function private.professional_credential_event_check() returns trigger language plpgsql as $$
declare
  c record;
  p record;
begin
  select * into c from private.professional_credentials where id = new.credential_id;
  select * into p from private.professional_profiles where id = c.profile_id;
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
    if c.recognition_body in ('federal_mediation_commission', 'national_register_judicial_experts') then
      if new.evidence_kind <> 'official_register' or new.register_url is null then
        raise exception 'Agrément ou inscription : vérification uniquement sur le registre officiel (adresse consultée obligatoire)' using errcode = 'check_violation';
      end if;
      if length(btrim(c.register_reference)) = 0 then
        raise exception 'Agrément ou inscription : référence d''inscription manquante' using errcode = 'check_violation';
      end if;
    end if;
  end if;
  new.created_at := now();
  return new;
end $$;
create trigger professional_credential_event_check_tg before insert on private.professional_credential_events
  for each row execute function private.professional_credential_event_check();
create trigger professional_credential_events_append_only before update or delete on private.professional_credential_events
  for each row execute function private.append_only();

create or replace function private.professional_credential_event_apply() returns trigger language plpgsql as $$
begin
  perform set_config('lc.credential_event', 'on', true);
  update private.professional_credentials set
    status = case new.action
      when 'start_review' then 'under_review' when 'verify' then 'verified' when 'to_confirm' then 'to_confirm'
      when 'reject' then 'rejected' when 'suspend' then 'suspended' when 'expire' then 'expired' else status end,
    evidence_kind = case when new.action = 'verify' then new.evidence_kind else evidence_kind end,
    evidence_reference = case when new.action = 'verify' then new.evidence_reference else evidence_reference end,
    verified_by = case when new.action = 'verify' then new.checked_by else verified_by end,
    verified_at = case when new.action = 'verify' then now() else verified_at end,
    valid_until = case when new.action = 'verify' then new.valid_until else valid_until end,
    last_checked_at = case when new.action = 'note' then last_checked_at else now() end
  where id = new.credential_id;
  perform set_config('lc.credential_event', '', true);
  return null;
end $$;
create trigger professional_credential_event_apply_tg after insert on private.professional_credential_events
  for each row execute function private.professional_credential_event_apply();

-- ---------------------------------------------------------------- 3. Lecture : statut effectif et libellé
-- Une vérification dépassée se lit « expirée » sans attendre un contrôle. Le libellé est une CLÉ de traduction :
-- « …_verified » n'existe que pour un statut vérifié sur registre officiel, non expiré.
create or replace view private.v_professional_credentials as
select c.*,
       case when c.status = 'verified' and c.valid_until < current_date then 'expired' else c.status end as effective_status,
       case
         when c.kind = 'mediator' and c.recognition_body = 'federal_mediation_commission' then
           case when c.status = 'verified' and c.valid_until >= current_date then 'mediator_accredited_verified'
                when c.status in ('to_confirm', 'expired') or (c.status = 'verified' and c.valid_until < current_date) then 'mediator_accreditation_to_confirm'
                else 'mediator_accreditation_declared' end
         when c.kind = 'mediator' then 'mediator_activity_declared'
         when c.kind = 'judicial_expert' then
           case when c.status = 'verified' and c.valid_until >= current_date then 'judicial_expert_registered_verified'
                when c.status in ('to_confirm', 'expired') or (c.status = 'verified' and c.valid_until < current_date) then 'judicial_expert_registration_to_confirm'
                else 'judicial_expert_registration_declared' end
         else
           case when c.status = 'verified' and c.valid_until >= current_date then 'private_expert_qualifications_checked'
                else 'private_expert_declared' end
       end as label_key
from private.professional_credentials c;

-- Rien de tout cela n'est lu par la bibliothèque publique ni par Lawgan.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'loi_claire_content_reader') then
    execute 'revoke all on private.professional_credentials, private.professional_credential_events, private.v_professional_credentials from loi_claire_content_reader';
  end if;
end $$;
