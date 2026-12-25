-- Lot 6 : Lawgan, l'assistant juridique. Migration ADDITIVE uniquement (aucune suppression, aucun changement de type).
--
-- Principes :
--   * Lawgan ne lit le droit QUE dans les vues content.v_lawgan_corpus / v_lawgan_citations (publié, validé, en vigueur),
--     avec le rôle de lecture loi_claire_content_reader : jamais un brouillon, une note interne ni une donnée personnelle ;
--   * les conversations sont des données personnelles : schéma private, texte CHIFFRÉ par l'application
--     (AES-256-GCM, clé DATA_ENCRYPTION_KEY), jamais utilisées comme corpus juridique ;
--   * conservation limitée : 24 h pour un visiteur anonyme, 24 mois d'inactivité pour un compte (purge par commande) ;
--   * l'usage des modèles d'IA est compté SANS aucun texte (ops.ai_usage) : sert aux plafonds de dépense et à la mesure.

-- ---------------------------------------------------------------- Citations : version exacte de la source
-- Ajout en fin de vue (create or replace ne permet que l'ajout de colonnes à la fin) : identifiant de la version de
-- la source et son extrait de référence, pour des citations structurées complètes.
create or replace view content.v_lawgan_citations as
  select vs.version_id, vs.section, vs.section_detail, vs.pinpoint, vs.supporting_excerpt,
         s.id as source_id, s.title as source_title, s.kind::text as source_kind, s.is_official, s.reference, s.publisher, s.url,
         s.language_code as source_language, sv.version_label, sv.in_force_from, sv.in_force_to, sv.published_on, sv.verification_status,
         sv.id as source_version_id, sv.excerpt as source_excerpt
    from content.legal_content_version_sources vs
    join content.v_lawgan_corpus lc on lc.version_id = vs.version_id
    join content.legal_source_versions sv on sv.id = vs.source_version_id
    join content.legal_sources s on s.id = sv.source_id;

-- ---------------------------------------------------------------- Conversations
create table private.lawgan_conversations (
  id             uuid primary key default gen_random_uuid(),
  -- Compte propriétaire ; nul pour un visiteur anonyme (identifié par l'empreinte HMAC d'un jeton de navigateur).
  user_id        uuid references private.users(id) on delete cascade,
  anon_key_hash  text check (anon_key_hash is null or length(anon_key_hash) = 64),
  language_code  text not null check (language_code in ('fr', 'nl', 'en')),
  -- Contexte juridique établi au fil de la conversation (pays, juridiction, domaine) : pas de texte libre.
  country_iso2   text check (country_iso2 is null or country_iso2 ~ '^[A-Z]{2}$'),
  jurisdiction_code text check (jurisdiction_code is null or length(jurisdiction_code) <= 40),
  domain         text check (domain is null or length(domain) <= 60),
  -- Titre et état détaillé (faits communiqués) : chiffrés.
  title_enc      text,
  state_enc      text,
  status         text not null default 'active' check (status in ('active', 'closed')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  expires_at     timestamptz not null,
  check ((user_id is null) <> (anon_key_hash is null))
);
create index lawgan_conversations_user_ix on private.lawgan_conversations(user_id, updated_at desc);
create index lawgan_conversations_anon_ix on private.lawgan_conversations(anon_key_hash, updated_at desc);
create index lawgan_conversations_expiry_ix on private.lawgan_conversations(expires_at);

-- ---------------------------------------------------------------- Messages
create table private.lawgan_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references private.lawgan_conversations(id) on delete cascade,
  role            text not null check (role in ('user', 'assistant')),
  -- Nature de la réponse (assistant) : questions de clarification, réponse documentée, refus motivé…
  kind            text not null check (kind in ('question', 'clarification', 'answer', 'insufficient', 'not_covered', 'safety', 'unavailable', 'refused')),
  -- Texte (utilisateur) ou réponse structurée (assistant, JSON) : chiffré.
  content_enc     text not null,
  -- Traçabilité, sans texte : versions de fiches récupérées (identifiants, empreintes, scores) et contrôles appliqués.
  retrieval       jsonb not null default '[]'::jsonb,
  flags           text[] not null default '{}',
  provider        text,
  model           text,
  prompt_version  text,
  tokens_in       integer not null default 0 check (tokens_in >= 0),
  tokens_out      integer not null default 0 check (tokens_out >= 0),
  cost_usd        numeric(12, 6) not null default 0 check (cost_usd >= 0),
  latency_ms      integer check (latency_ms is null or latency_ms >= 0),
  created_at      timestamptz not null default now()
);
create index lawgan_messages_conversation_ix on private.lawgan_messages(conversation_id, created_at);

-- ---------------------------------------------------------------- Signalements
-- La personne qui signale accepte que l'équipe lise LA question et LA réponse concernées (copie chiffrée) : rien d'autre
-- de la conversation n'est accessible à l'équipe. Supprimer la conversation supprime le signalement.
create table private.lawgan_reports (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references private.lawgan_conversations(id) on delete cascade,
  message_id      uuid not null references private.lawgan_messages(id) on delete cascade,
  country_iso2    text check (country_iso2 is null or country_iso2 ~ '^[A-Z]{2}$'),
  reason          text not null check (reason in ('wrong_law', 'wrong_jurisdiction', 'missing_source', 'unclear', 'outdated', 'harmful', 'other')),
  excerpt_enc     text not null,
  comment_enc     text,
  status          text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  resolution      text check (resolution is null or length(resolution) <= 2000),
  handled_by      uuid references private.users(id) on delete set null,
  handled_at      timestamptz,
  created_at      timestamptz not null default now(),
  unique (message_id)
);
create index lawgan_reports_status_ix on private.lawgan_reports(status, created_at);

-- ---------------------------------------------------------------- Usage et coût des modèles (sans aucun texte)
create table ops.ai_usage (
  id            uuid primary key default gen_random_uuid(),
  at            timestamptz not null default now(),
  feature       text not null check (feature in ('lawgan.answer', 'lawgan.bench')),
  provider      text not null check (length(provider) <= 40),
  model         text not null check (length(model) <= 80),
  user_id       uuid references private.users(id) on delete set null,
  anonymous     boolean not null default false,
  -- reserved : réservation de budget avant l'appel ; remplacée par le résultat réel après l'appel.
  outcome       text not null check (outcome in ('reserved', 'ok', 'provider_error', 'timeout', 'invalid_output', 'refusal', 'budget_refused', 'rate_limited')),
  tokens_in     integer not null default 0 check (tokens_in >= 0),
  tokens_out    integer not null default 0 check (tokens_out >= 0),
  cost_usd      numeric(12, 6) not null default 0 check (cost_usd >= 0),
  latency_ms    integer check (latency_ms is null or latency_ms >= 0),
  retrievals    integer not null default 0 check (retrievals >= 0),
  no_source     boolean not null default false
);
create index ai_usage_at_ix on ops.ai_usage(at);
create index ai_usage_user_ix on ops.ai_usage(user_id, at);
