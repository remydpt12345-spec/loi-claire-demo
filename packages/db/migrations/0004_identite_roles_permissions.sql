-- 0004 · Identité : comptes, sessions, second facteur, limitation de débit, rôles et permissions (RBAC),
-- consentements, suivi des e-mails transactionnels. Ajouts uniquement (aucune instruction destructive).
-- Tables d'authentification au format attendu par Better Auth (noms de champs adaptés en snake_case).

-- ---------------------------------------------------------------- Comptes
create table private.users (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null default '' check (length(name) <= 100),
  email              citext not null unique check (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  email_verified     boolean not null default false,
  image              text,
  two_factor_enabled boolean not null default false,
  preferred_language text not null default 'fr' references content.languages(code),
  country_id         uuid references content.countries(id) on delete restrict,
  status             text not null default 'active' check (status in ('active', 'suspended', 'disabled')),
  status_reason      text check (status_reason is null or length(status_reason) <= 500),
  status_changed_at  timestamptz,
  last_sign_in_at    timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index users_country_ix on private.users(country_id);
create index users_unverified_ix on private.users(created_at) where not email_verified;

-- Jetons de session (cookie httpOnly). L'adresse IP n'est conservée que pendant la vie de la session.
create table private.sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references private.users(id) on delete cascade,
  token      text not null unique,
  expires_at timestamptz not null,
  ip_address text,
  user_agent text check (user_agent is null or length(user_agent) <= 512),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sessions_user_ix on private.sessions(user_id);
create index sessions_expires_ix on private.sessions(expires_at);

-- Identifiants de connexion. `password` = empreinte (scrypt) calculée par Better Auth, jamais le mot de passe.
create table private.accounts (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references private.users(id) on delete cascade,
  account_id               text not null,
  provider_id              text not null,
  access_token             text,
  refresh_token            text,
  id_token                 text,
  access_token_expires_at  timestamptz,
  refresh_token_expires_at timestamptz,
  scope                    text,
  password                 text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (provider_id, account_id)
);
create index accounts_user_ix on private.accounts(user_id);

-- Jetons à usage unique (vérification d'e-mail, réinitialisation du mot de passe).
create table private.verifications (
  id         uuid primary key default gen_random_uuid(),
  identifier text not null,
  value      text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index verifications_identifier_ix on private.verifications(identifier);
create index verifications_expires_ix on private.verifications(expires_at);

-- Second facteur (TOTP). Secret et codes de récupération chiffrés par Better Auth avec la clé du serveur.
create table private.two_factors (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null unique references private.users(id) on delete cascade,
  secret                    text not null,
  backup_codes              text not null,
  verified                  boolean not null default false,
  failed_verification_count integer not null default 0,
  locked_until              timestamptz
);

-- Compteurs de limitation de débit partagés entre toutes les instances de l'application.
create table private.rate_limits (
  id           uuid primary key default gen_random_uuid(),
  key          text not null unique,
  count        integer not null,
  last_request bigint not null
);

-- ---------------------------------------------------------------- Rôles et permissions
-- Le catalogue (rôles, permissions, matrice) est défini dans le code relu (@loi-claire/auth/rbac)
-- et synchronisé ici ; les attributions aux personnes sont des données.
create table private.roles (
  key          text primary key check (key ~ '^[a-z_]+$'),
  scope        text not null check (scope in ('implicit', 'global', 'country')),
  internal     boolean not null,
  requires_mfa boolean not null,
  assignable   boolean not null,
  rank         smallint not null,      -- ordre de privilège : on n'attribue jamais un rôle de rang ≥ au sien
  check (not internal or requires_mfa) -- tout rôle interne exige le second facteur
);

create table private.permissions (
  key         text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  description text not null
);

create table private.role_permissions (
  role_key       text not null references private.roles(key) on delete cascade,
  permission_key text not null references private.permissions(key) on delete cascade,
  primary key (role_key, permission_key)
);

create table private.user_roles (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references private.users(id) on delete cascade,
  role_key        text not null references private.roles(key) on delete restrict,
  country_id      uuid references content.countries(id) on delete restrict,
  jurisdiction_id uuid references content.jurisdictions(id) on delete restrict,
  granted_by      uuid references private.users(id) on delete set null,
  granted_at      timestamptz not null default now(),
  expires_at      timestamptz,
  check (jurisdiction_id is null or country_id is not null),
  check (granted_by is distinct from user_id)   -- personne ne s'attribue un rôle à soi-même
);
create unique index user_roles_unique_ux on private.user_roles (user_id, role_key, country_id, jurisdiction_id) nulls not distinct;
create index user_roles_user_ix on private.user_roles(user_id);

create or replace function private.user_roles_scope_check() returns trigger language plpgsql as $$
declare r record;
begin
  select scope, assignable into r from private.roles where key = new.role_key;
  if not r.assignable then
    raise exception 'Rôle % non attribuable', new.role_key using errcode = 'check_violation';
  end if;
  if r.scope = 'global' and new.country_id is not null then
    raise exception 'Le rôle % est global : pas de pays', new.role_key using errcode = 'check_violation';
  end if;
  if r.scope = 'country' and new.country_id is null then
    raise exception 'Le rôle % exige un pays', new.role_key using errcode = 'check_violation';
  end if;
  if new.jurisdiction_id is not null and (select country_id from content.jurisdictions where id = new.jurisdiction_id) <> new.country_id then
    raise exception 'Juridiction hors du pays de l''attribution' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger user_roles_scope_ck before insert or update on private.user_roles
  for each row execute function private.user_roles_scope_check();

-- ---------------------------------------------------------------- Consentements (historique, jamais réécrit)
create table private.consents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references private.users(id) on delete cascade,
  purpose     text not null check (purpose in ('terms', 'privacy', 'product_emails')),
  version     text not null,
  granted     boolean not null,
  source      text not null check (source in ('sign_up', 'settings')),
  recorded_at timestamptz not null default now()
);
create index consents_user_ix on private.consents(user_id, purpose, recorded_at desc);

create or replace function private.consents_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'L''historique des consentements ne se modifie pas : ajouter une nouvelle ligne' using errcode = 'insufficient_privilege';
end $$;
create trigger consents_no_update before update on private.consents
  for each row execute function private.consents_append_only();

-- ---------------------------------------------------------------- E-mails transactionnels
-- Suivi sans contenu ni adresse : modèle, langue, fournisseur, acceptation par le fournisseur.
create table private.email_deliveries (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid references private.users(id) on delete set null,
  template            text not null,
  locale              text not null,
  provider            text not null,
  status              text not null check (status in ('accepted', 'failed')),
  provider_message_id text,
  error_code          text,
  created_at          timestamptz not null default now()
);
create index email_deliveries_created_ix on private.email_deliveries(created_at);

-- Boîte d'envoi locale : développement et tests UNIQUEMENT (refusée par l'application ailleurs).
create table private.dev_email_outbox (
  id         uuid primary key default gen_random_uuid(),
  to_address text not null,
  subject    text not null,
  text_body  text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- Audit : sujet pseudonymisé
-- Empreinte HMAC (clé serveur) d'un identifiant (ex. e-mail tenté à la connexion) : permet de compter les échecs
-- par compte sans stocker l'adresse.
alter table private.audit_logs add column subject_hash text check (subject_hash is null or subject_hash ~ '^[0-9a-f]{64}$');
create index audit_logs_subject_ix on private.audit_logs(subject_hash, action, at) where subject_hash is not null;
create index audit_logs_actor_ix on private.audit_logs(actor_user_id, at);

-- ---------------------------------------------------------------- Traçabilité des contenus : vraies personnes
-- Supprimer un compte ayant rédigé, validé ou activé est refusé : on le désactive (responsabilité éditoriale).
alter table content.legal_content_versions
  add constraint legal_content_versions_author_fk foreign key (author_id) references private.users(id) on delete restrict,
  add constraint legal_content_versions_validator_fk foreign key (validated_by) references private.users(id) on delete restrict;
alter table content.content_reviews
  add constraint content_reviews_reviewer_fk foreign key (reviewer_id) references private.users(id) on delete restrict;
alter table content.legal_source_versions
  add constraint legal_source_versions_retrieved_by_fk foreign key (retrieved_by) references private.users(id) on delete restrict;
alter table content.countries
  add constraint countries_activated_by_fk foreign key (activated_by) references private.users(id) on delete restrict;

create trigger users_touch before update on private.users for each row execute function content.touch_updated_at();
