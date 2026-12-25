# Réglages communs à la fabrication et au démarrage. Aucun secret ici.
export APP_ENV=interactive_demo DEMO_PREVIEW=true EMAIL_PROVIDER=dev_outbox SITE_ACCESS=public SITE_INDEXING=false \
  LAWGAN_ENABLED=true LAWGAN_DEMO=true LAWGAN_ALLOW_ANONYMOUS=true LAWGAN_PROVIDER=none LAWGAN_FALLBACK_PROVIDER=none \
  CLIENT_IP_HEADER=x-real-ip DATABASE_SAME_SERVER=true DEMO_TEMPLATE=lc_modele_demo
MODELE=/srv/modele
# Réglages de PostgreSQL : petite mémoire ; aucune garantie de survie à une panne, puisque tout est jetable.
# Peu d'itérations de mot de passe : ils sont tirés au hasard (192 bits), changés à chaque démarrage et jamais tapés par personne.
PG_REGLAGES="-c listen_addresses=127.0.0.1 -c port=5433 -c unix_socket_directories=/srv/prise -c shared_buffers=24MB -c work_mem=2MB
  -c maintenance_work_mem=16MB -c max_connections=80 -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c wal_level=minimal
  -c max_wal_senders=0 -c max_wal_size=96MB -c min_wal_size=32MB -c autovacuum_max_workers=1 -c autovacuum_naptime=300 -c jit=off
  -c max_worker_processes=2 -c max_parallel_workers=0 -c password_encryption=scram-sha-256 -c scram_iterations=64 -c log_min_messages=warning
  -c log_min_error_statement=panic -c logging_collector=off -c temp_file_limit=64MB"
admin() { psql -h /srv/prise -p 5433 -U postgres -d postgres -v ON_ERROR_STOP=1 -qAt "$@"; }
hasard() { node -e "console.log(require('crypto').randomBytes(${1}).toString('${2}'))"; }
