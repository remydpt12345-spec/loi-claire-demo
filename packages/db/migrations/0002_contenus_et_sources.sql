-- 0002 · Sources officielles (et leurs versions), fiches juridiques (et leurs versions), validation.
-- Règles portées par la base, pas seulement par le code :
--   * une version publiée ou validée est immuable (seul son statut évolue) ;
--   * valider ou publier exige un validateur différent de l'auteur et au moins une source OFFICIELLE
--     dont la version est en vigueur à la date d'application de la fiche ;
--   * une traduction est une version à part entière, avec sa propre validation juridique ;
--   * une seule version publiée par fiche et par langue ; jamais dans une langue non activée pour le pays.

-- ---------------------------------------------------------------- Sources
create type content.source_kind as enum ('legislation', 'regulation', 'official_guidance', 'case_law', 'secondary');
create type content.source_status as enum ('active', 'broken_link', 'repealed', 'superseded');

create table content.legal_sources (
  id              uuid primary key default gen_random_uuid(),
  country_id      uuid not null references content.countries(id) on delete restrict,
  jurisdiction_id uuid references content.jurisdictions(id) on delete restrict,
  kind            content.source_kind not null,
  is_official     boolean generated always as (kind <> 'secondary') stored,
  title           text not null check (length(title) between 5 and 500),
  reference       text,                 -- ex. « Code civil, livre 3 » ; identifiant ELI/NUMAC si connu
  publisher       text not null,
  url             text not null check (url ~ '^https://'),
  language_code   text not null references content.languages(code),
  status          content.source_status not null default 'active',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (url)
);
create index legal_sources_country_ix on content.legal_sources(country_id, kind);
create trigger legal_sources_touch before update on content.legal_sources
  for each row execute function content.touch_updated_at();

-- Une version = l'état d'une source à une date, avec l'extrait conservé et son empreinte.
create table content.legal_source_versions (
  id             uuid primary key default gen_random_uuid(),
  source_id      uuid not null references content.legal_sources(id) on delete restrict,
  version_label  text not null,
  in_force_from  date not null,
  in_force_to    date,
  published_on   date,
  excerpt        text,                  -- texte pertinent recopié depuis la source officielle (jamais inventé)
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[0-9a-f]{64}$'),
  retrieved_at   timestamptz not null,
  retrieved_by   uuid,
  created_at     timestamptz not null default now(),
  unique (source_id, version_label),
  check (in_force_to is null or in_force_to > in_force_from),
  -- Deux versions d'une même source ne peuvent pas être en vigueur en même temps.
  exclude using gist (source_id with =, daterange(in_force_from, in_force_to, '[)') with &&)
);

-- ---------------------------------------------------------------- Fiches
create type content.legal_content_kind as enum ('guide', 'procedure', 'rule_summary');
create type content.version_status as enum ('draft', 'in_review', 'validated', 'published', 'archived', 'to_revalidate');

create table content.legal_contents (
  id                      uuid primary key default gen_random_uuid(),
  country_id              uuid not null references content.countries(id) on delete restrict,
  category_id             uuid not null references content.legal_categories(id) on delete restrict,
  slug                    text not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,100}$'),
  kind                    content.legal_content_kind not null default 'guide',
  review_frequency_months smallint not null default 12 check (review_frequency_months between 1 and 36),
  created_at              timestamptz not null default now(),
  archived_at             timestamptz,
  unique (country_id, slug)
);

-- Juridictions dont relève la fiche (une fiche « bail » relève de chaque Région, plus du fédéral pour le juge).
create table content.legal_content_jurisdictions (
  content_id      uuid not null references content.legal_contents(id) on delete cascade,
  jurisdiction_id uuid not null references content.jurisdictions(id) on delete restrict,
  role            text not null default 'applicable' check (role in ('applicable', 'procedure', 'competent_court')),
  primary key (content_id, jurisdiction_id)
);

create or replace function content.check_content_jurisdiction_country() returns trigger language plpgsql as $$
begin
  if (select country_id from content.legal_contents where id = new.content_id)
     is distinct from (select country_id from content.jurisdictions where id = new.jurisdiction_id) then
    raise exception 'Juridiction d''un autre pays que la fiche : les droits de deux pays ne se mélangent jamais'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger legal_content_jurisdictions_ck before insert or update on content.legal_content_jurisdictions
  for each row execute function content.check_content_jurisdiction_country();

create table content.legal_content_versions (
  id                uuid primary key default gen_random_uuid(),
  content_id        uuid not null references content.legal_contents(id) on delete restrict,
  language_code     text not null references content.languages(code),
  version_no        integer not null check (version_no >= 1),
  translation_of_id uuid references content.legal_content_versions(id) on delete restrict,
  status            content.version_status not null default 'draft',
  origin            text not null default 'editorial' check (origin in ('editorial', 'import_v1', 'translation')),
  title             text not null check (length(title) between 5 and 200),
  summary           text not null default '',
  -- Sections de la fiche. Clés autorisées seulement ; une section absente n'est jamais inventée.
  sections          jsonb not null default '{}'::jsonb check (
    jsonb_typeof(sections) = 'object' and sections - array[
      'situation', 'rule', 'conditions', 'exceptions', 'procedure', 'deadlines',
      'documents_needed', 'competent_bodies', 'regional_variants'
    ] = '{}'::jsonb
  ),
  keywords          text[] not null default '{}',
  valid_from        date,
  valid_to          date,
  verified_at       date,
  review_due_at     date,
  author_id         uuid,
  validated_by      uuid,
  validated_at      timestamptz,
  validation_note   text,
  published_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (content_id, language_code, version_no),
  check (valid_to is null or valid_from is null or valid_to > valid_from),
  constraint versions_validation_trace_ck check (
    status not in ('validated', 'published')
    or (validated_by is not null and validated_at is not null and verified_at is not null and valid_from is not null)
  ),
  constraint versions_four_eyes_ck check (validated_by is null or author_id is null or validated_by <> author_id),
  constraint versions_published_at_ck check (status <> 'published' or published_at is not null),
  constraint versions_translation_origin_ck check ((translation_of_id is null) = (origin <> 'translation'))
);
create unique index legal_content_versions_one_published_ux
  on content.legal_content_versions(content_id, language_code) where status = 'published';
create index legal_content_versions_review_ix on content.legal_content_versions(review_due_at) where status = 'published';
create index legal_content_versions_keywords_ix on content.legal_content_versions using gin (keywords);

-- Lien fiche ↔ version précise d'une source, avec l'extrait exact qui fonde une section.
-- C'est la base de la vérification « cette source soutient-elle vraiment cette affirmation ? » (Lawgan).
create table content.legal_content_version_sources (
  version_id        uuid not null references content.legal_content_versions(id) on delete cascade,
  source_version_id uuid not null references content.legal_source_versions(id) on delete restrict,
  section           text not null check (section in (
    'summary', 'situation', 'rule', 'conditions', 'exceptions', 'procedure', 'deadlines',
    'documents_needed', 'competent_bodies', 'regional_variants')),
  pinpoint          text not null default '',   -- article, paragraphe, page
  supporting_excerpt text not null check (length(supporting_excerpt) >= 10),
  primary key (version_id, source_version_id, section, pinpoint)
);

create table content.content_reviews (
  id         uuid primary key default gen_random_uuid(),
  version_id uuid not null references content.legal_content_versions(id) on delete restrict,
  reviewer_id uuid not null,
  decision   text not null check (decision in ('approve', 'request_changes', 'reject')),
  comment    text not null default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- Règles du cycle de vie
create or replace function content.version_lifecycle() returns trigger language plpgsql as $$
declare
  allowed text[];
  content_country uuid;
  freq smallint;
begin
  -- Langue activée pour le pays de la fiche.
  select c.country_id, c.review_frequency_months into content_country, freq
    from content.legal_contents c where c.id = new.content_id;
  if not exists (select 1 from content.country_languages cl
                 where cl.country_id = content_country and cl.language_code = new.language_code and cl.enabled) then
    raise exception 'Langue % non activée pour le pays de cette fiche', new.language_code using errcode = 'check_violation';
  end if;

  -- Une traduction vise une autre langue de la même fiche.
  if new.translation_of_id is not null and not exists (
       select 1 from content.legal_content_versions s
       where s.id = new.translation_of_id and s.content_id = new.content_id and s.language_code <> new.language_code) then
    raise exception 'Une traduction doit viser une autre langue de la même fiche' using errcode = 'check_violation';
  end if;

  if tg_op = 'UPDATE' then
    -- Transitions autorisées.
    allowed := case old.status
      when 'draft'         then array['draft', 'in_review', 'archived']
      when 'in_review'     then array['in_review', 'draft', 'validated', 'archived']
      when 'validated'     then array['validated', 'published', 'draft', 'archived']
      when 'published'     then array['published', 'archived', 'to_revalidate']
      when 'to_revalidate' then array['to_revalidate', 'in_review', 'archived']
      when 'archived'      then array['archived']
    end;
    if not (new.status::text = any(allowed)) then
      raise exception 'Transition interdite : % → %', old.status, new.status using errcode = 'check_violation';
    end if;
    -- Contenu figé dès la validation : seule l'évolution du statut (et ses dates) est permise.
    if old.status in ('validated', 'published', 'archived', 'to_revalidate') and new.status <> 'draft' and (
         new.title, new.summary, new.sections, new.keywords, new.valid_from, new.valid_to, new.verified_at,
         new.language_code, new.content_id, new.version_no, new.author_id, new.translation_of_id)
         is distinct from (
         old.title, old.summary, old.sections, old.keywords, old.valid_from, old.valid_to, old.verified_at,
         old.language_code, old.content_id, old.version_no, old.author_id, old.translation_of_id) then
      raise exception 'Version figée : créer une nouvelle version pour modifier le contenu' using errcode = 'check_violation';
    end if;
    if old.status = 'validated' and new.status = 'draft' then
      new.validated_by := null; new.validated_at := null; new.validation_note := null;
    end if;
  elsif new.status in ('validated', 'published') then
    raise exception 'Une version naît en brouillon ; la validation suit le circuit de relecture' using errcode = 'check_violation';
  end if;

  -- Valider ou publier : au moins une source officielle en vigueur à la date d'application.
  if new.status in ('validated', 'published') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    if not exists (
      select 1
      from content.legal_content_version_sources vs
      join content.legal_source_versions sv on sv.id = vs.source_version_id
      join content.legal_sources s on s.id = sv.source_id
      where vs.version_id = new.id
        and s.is_official and s.status = 'active'
        and s.country_id = content_country
        and sv.in_force_from <= new.valid_from
        and (sv.in_force_to is null or sv.in_force_to > new.valid_from)
    ) then
      raise exception 'Validation refusée : aucune source officielle en vigueur au % liée à cette version', new.valid_from
        using errcode = 'check_violation';
    end if;
    new.review_due_at := coalesce(new.review_due_at, (new.verified_at + make_interval(months => freq))::date);
  end if;

  return new;
end $$;
create trigger legal_content_versions_lifecycle before insert or update on content.legal_content_versions
  for each row execute function content.version_lifecycle();
create trigger legal_content_versions_touch before update on content.legal_content_versions
  for each row execute function content.touch_updated_at();

-- Les liens vers les sources d'une version figée ne bougent plus.
create or replace function content.version_sources_frozen() returns trigger language plpgsql as $$
declare st content.version_status;
begin
  select status into st from content.legal_content_versions where id = coalesce(new.version_id, old.version_id);
  if st in ('validated', 'published', 'archived', 'to_revalidate') then
    raise exception 'Sources figées pour une version %', st using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger legal_content_version_sources_frozen before insert or update or delete on content.legal_content_version_sources
  for each row execute function content.version_sources_frozen();

-- Une source citée par une version publiée ne peut plus être modifiée silencieusement.
create or replace function content.source_version_immutable() returns trigger language plpgsql as $$
begin
  if (new.excerpt, new.in_force_from, new.content_sha256, new.source_id, new.version_label)
     is distinct from (old.excerpt, old.in_force_from, old.content_sha256, old.source_id, old.version_label) then
    raise exception 'Une version de source est immuable : en créer une nouvelle' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger legal_source_versions_immutable before update on content.legal_source_versions
  for each row execute function content.source_version_immutable();

-- Vue publique : ce qui peut être montré aux visiteurs et, plus tard, utilisé par Lawgan.
create view content.v_public_versions as
select v.*, c.country_id, c.category_id, c.slug, c.kind
from content.legal_content_versions v
join content.legal_contents c on c.id = v.content_id
join content.countries co on co.id = c.country_id
where v.status = 'published'
  and co.status = 'active'
  and c.archived_at is null
  and v.valid_from <= current_date
  and (v.valid_to is null or v.valid_to > current_date);

-- Activation d'un pays : uniquement s'il a au moins une fiche publiée dans chacune de ses langues activées.
create or replace function content.country_activation_guard() returns trigger language plpgsql as $$
declare missing text;
begin
  if new.status = 'active' and old.status is distinct from 'active' then
    select string_agg(cl.language_code, ', ') into missing
      from content.country_languages cl
      where cl.country_id = new.id and cl.enabled
        and not exists (select 1 from content.legal_content_versions v
                        join content.legal_contents c on c.id = v.content_id
                        where c.country_id = new.id and v.language_code = cl.language_code and v.status = 'published');
    if missing is not null or not exists (select 1 from content.country_languages where country_id = new.id and enabled) then
      raise exception 'Activation refusée : contenus validés et publiés manquants (langues : %)', coalesce(missing, 'aucune activée')
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger countries_activation_guard before update on content.countries
  for each row execute function content.country_activation_guard();
