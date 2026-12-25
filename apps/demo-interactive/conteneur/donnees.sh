# Données fictives : fabrication, empreinte, remise en place. À charger après reglages.sh.
# Empreinte : ce que contient le modèle. Si un seul compte diffère après une remise en place, tout est refabriqué.
empreinte() {
  psql -h /srv/prise -p 5433 -U postgres -d lc_modele_demo -v ON_ERROR_STOP=1 -qAt <<'SQL'
select concat_ws(' ',
  'publiees=' || (select count(*) from content.legal_content_versions where status::text = 'published'),
  'en_cours=' || (select count(*) from content.legal_content_versions where status::text not in ('published', 'archived')),
  'comptes=' || (select count(*) from private.users where email like '%@demo.invalid'),
  'autres_comptes=' || (select count(*) from private.users where email not like '%@demo.invalid' and email !~ '(\.test|\.invalid)$'),
  'roles=' || (select count(*) from private.user_roles),
  'travaux=' || (select count(*) from private.editorial_assignments),
  'textes=' || (select md5(string_agg(title || coalesce(summary, ''), '|' order by title, language_code)) from content.legal_content_versions));
SQL
}
demarrer_base() { pg_ctl -w -s -t 120 -o "$(echo $PG_REGLAGES)" start; }
arreter_base() { pg_ctl -w -s -m "${1:-fast}" stop >/dev/null 2>&1 || true; }

# Refabrique tout depuis zéro : base neuve, règles, rôles, fiches, personnages, travaux en cours.
fabriquer() {
  arreter_base immediate
  rm -rf "${PGDATA:?}"/* "${PGDATA:?}"/.[!.]* 2>/dev/null || true
  chmod 700 "$PGDATA"
  initdb -U postgres --auth-local=peer --auth-host=scram-sha-256 --encoding=UTF8 --locale=C.UTF-8 >/dev/null
  sed -i 's/^local .*/local all postgres peer/' "$PGDATA/pg_hba.conf"
  demarrer_base
  local p; p="$(hasard 24 hex)"
  admin <<SQL
create role lcdemo_site login nocreatedb nocreaterole password '$p';
create role lcdemo_gestion login createdb nocreaterole in role lcdemo_site;
alter role lcdemo_site set statement_timeout = '15s';
alter role lcdemo_site set idle_in_transaction_session_timeout = '15s';
revoke connect on database postgres from public;
grant connect on database postgres to lcdemo_gestion;
create database lc_modele_demo owner lcdemo_site;
SQL
  DATABASE_URL="postgres://lcdemo_site:$p@127.0.0.1:5433/lc_modele_demo" PUBLIC_SITE_URL=http://localhost:10000 \
    BETTER_AUTH_SECRET="$(hasard 32 hex)" DATA_ENCRYPTION_KEY="$(hasard 32 base64)" node conteneur/preparer.mjs interactive-demo
  admin -c "alter database lc_modele_demo is_template true" -c "alter role lcdemo_site password null" -c "vacuum" -c "checkpoint"
}

# Remet en place la copie d'origine, puis la contrôle.
remettre() {
  rm -rf "${PGDATA:?}"/* "${PGDATA:?}"/.[!.]* 2>/dev/null || true
  cp -a "$MODELE/." "$PGDATA/" && chmod 700 "$PGDATA" && rm -f "$PGDATA/postmaster.pid" \
    && demarrer_base && [ "$(empreinte)" = "$(cat "$MODELE.empreinte")" ]
}
