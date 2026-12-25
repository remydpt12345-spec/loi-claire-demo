-- 0001 · Fondations : schémas, langues, pays, territoires, juridictions, catégories.
-- Principe : le droit est toujours rattaché à un pays ET à une juridiction précise.
-- Les territoires (régions, provinces, communes, zones linguistiques) sont distincts des juridictions
-- (autorités dont émane la règle : État fédéral, Région, Communauté…).

create extension if not exists pgcrypto;
create extension if not exists citext;
create extension if not exists btree_gist;

create schema if not exists content;   -- contenus publics : droit, sources, référentiels
create schema if not exists private;   -- données personnelles et journal d'audit

create or replace function content.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Libellés traduits : objet JSON { "fr": "...", "nl": "...", ... } avec au minimum le français.
create or replace function content.is_i18n_label(v jsonb) returns boolean language sql immutable as $$
  select jsonb_typeof(v) = 'object'
     and v ? 'fr'
     and not exists (
       select 1 from jsonb_each(v) e
       where e.key !~ '^[a-z]{2}$' or jsonb_typeof(e.value) <> 'string' or length(e.value #>> '{}') = 0
     )
$$;

-- ---------------------------------------------------------------- Langues
create table content.languages (
  code        text primary key check (code ~ '^[a-z]{2}$'),
  name        text not null,
  native_name text not null,
  enabled     boolean not null default false,
  position    smallint not null default 0
);

-- ---------------------------------------------------------------- Pays
create type content.country_status as enum ('draft', 'validating', 'active', 'suspended');

create table content.countries (
  id               uuid primary key default gen_random_uuid(),
  iso2             char(2) not null unique check (iso2 ~ '^[A-Z]{2}$'),
  names            jsonb not null check (content.is_i18n_label(names)),
  status           content.country_status not null default 'draft',
  default_language text not null references content.languages(code),
  activated_at     timestamptz,
  activated_by     uuid,            -- référence vers private.users ajoutée avec l'authentification (lot 2)
  activation_note  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- Un pays actif porte toujours la trace de qui l'a activé, quand et pourquoi.
  constraint countries_activation_trace_ck check (
    status <> 'active' or (activated_at is not null and activated_by is not null and length(coalesce(activation_note, '')) >= 10)
  )
);
create trigger countries_touch before update on content.countries
  for each row execute function content.touch_updated_at();

-- Langues proposées dans un pays. « officielle » ≠ « activée » : l'allemand est officiel en Belgique
-- mais n'est activé que lorsque des contenus validés existent dans cette langue.
create table content.country_languages (
  country_id    uuid not null references content.countries(id) on delete restrict,
  language_code text not null references content.languages(code) on delete restrict,
  is_official   boolean not null,
  enabled       boolean not null default false,
  primary key (country_id, language_code)
);

-- ---------------------------------------------------------------- Territoires
create type content.territory_kind as enum ('region', 'province', 'district', 'municipality', 'language_area', 'other');

create table content.territories (
  id         uuid primary key default gen_random_uuid(),
  country_id uuid not null references content.countries(id) on delete restrict,
  parent_id  uuid references content.territories(id) on delete restrict,
  kind       content.territory_kind not null,
  code       text not null check (code ~ '^[A-Z]{2}-[A-Z0-9-]{1,12}$'),  -- ISO 3166-2 quand il existe
  names      jsonb not null check (content.is_i18n_label(names)),
  created_at timestamptz not null default now(),
  unique (country_id, code),
  check (parent_id is distinct from id)
);
create index territories_parent_ix on content.territories(parent_id);

-- ---------------------------------------------------------------- Juridictions (sources de la règle)
create type content.jurisdiction_kind as enum ('national', 'federal', 'regional', 'community', 'provincial', 'local', 'other');

create table content.jurisdictions (
  id         uuid primary key default gen_random_uuid(),
  country_id uuid not null references content.countries(id) on delete restrict,
  parent_id  uuid references content.jurisdictions(id) on delete restrict,
  kind       content.jurisdiction_kind not null,
  code       text not null check (code ~ '^[A-Z]{2}-[A-Z0-9-]{1,20}$'),
  names      jsonb not null check (content.is_i18n_label(names)),
  description jsonb check (description is null or content.is_i18n_label(description)),
  -- Couvre tout le territoire du pays (État fédéral) ou seulement les territoires listés ci-dessous.
  whole_country boolean not null default false,
  created_at timestamptz not null default now(),
  unique (country_id, code),
  check (parent_id is distinct from id)
);

create table content.jurisdiction_territories (
  jurisdiction_id uuid not null references content.jurisdictions(id) on delete cascade,
  territory_id    uuid not null references content.territories(id) on delete restrict,
  note            text,
  primary key (jurisdiction_id, territory_id)
);

-- Cohérence : une juridiction ne couvre que des territoires de son propre pays ;
-- une juridiction « tout le pays » ne liste pas de territoires.
create or replace function content.check_jurisdiction_territory() returns trigger language plpgsql as $$
declare j record; t_country uuid;
begin
  select country_id, whole_country into j from content.jurisdictions where id = new.jurisdiction_id;
  select country_id into t_country from content.territories where id = new.territory_id;
  if j.country_id <> t_country then
    raise exception 'Territoire d''un autre pays que la juridiction' using errcode = 'check_violation';
  end if;
  if j.whole_country then
    raise exception 'Une juridiction couvrant tout le pays ne liste pas de territoires' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger jurisdiction_territories_ck before insert or update on content.jurisdiction_territories
  for each row execute function content.check_jurisdiction_territory();

-- Parent dans le même pays (territoires et juridictions).
create or replace function content.check_same_country_parent() returns trigger language plpgsql as $$
declare parent_country uuid;
begin
  if new.parent_id is null then return new; end if;
  execute format('select country_id from %I.%I where id = $1', tg_table_schema, tg_table_name)
    into parent_country using new.parent_id;
  if parent_country is distinct from new.country_id then
    raise exception 'Le parent doit appartenir au même pays' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger territories_parent_ck before insert or update on content.territories
  for each row execute function content.check_same_country_parent();
create trigger jurisdictions_parent_ck before insert or update on content.jurisdictions
  for each row execute function content.check_same_country_parent();

-- ---------------------------------------------------------------- Catégories de la vie courante
create table content.legal_categories (
  id       uuid primary key default gen_random_uuid(),
  slug     text not null unique check (slug ~ '^[a-z][a-z0-9-]{1,40}$'),
  names    jsonb not null check (content.is_i18n_label(names)),
  icon     text not null,
  position smallint not null default 0
);
