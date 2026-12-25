-- 0003 · Journal d'audit (ajout seul) et séparation des accès public / privé.

create table private.audit_logs (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  actor_user_id uuid,                  -- null = système
  actor_role    text,
  action        text not null check (action ~ '^[a-z_]+(\.[a-z_]+)+$'),   -- ex. content.publish
  target_type   text,
  target_id     text,
  ip_hash       text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),  -- jamais l'adresse IP en clair
  metadata      jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object')
);
create index audit_logs_at_ix on private.audit_logs(at);
create index audit_logs_target_ix on private.audit_logs(target_type, target_id);

create or replace function private.audit_logs_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'Le journal d''audit est en ajout seul' using errcode = 'insufficient_privilege';
end $$;
create trigger audit_logs_no_update before update or delete on private.audit_logs
  for each row execute function private.audit_logs_append_only();
create trigger audit_logs_no_truncate before truncate on private.audit_logs
  for each statement execute function private.audit_logs_append_only();

-- Rôle de lecture du droit public : utilisé par la recherche et Lawgan. Il ne voit JAMAIS le schéma privé.
-- Le rôle est créé par l'administrateur de la base (infra/sql/roles.sql) ; ici on ne fait qu'accorder les droits
-- s'il existe, pour rester compatible avec les bases gérées.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'loi_claire_content_reader') then
    execute 'grant usage on schema content to loi_claire_content_reader';
    execute 'grant select on all tables in schema content to loi_claire_content_reader';
    execute 'alter default privileges in schema content grant select on tables to loi_claire_content_reader';
    execute 'revoke all on schema private from loi_claire_content_reader';
  end if;
end $$;
revoke all on schema private from public;
