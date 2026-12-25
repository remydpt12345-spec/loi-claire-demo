import postgres, { type Sql } from "postgres";

export type { Sql };

/** Connexion PostgreSQL. `max` modeste : l'hébergement serverless multiplie les instances. */
export function createSql(url: string, options: { max?: number; application?: string; idleSeconds?: number } = {}): Sql {
  return postgres(url, {
    max: options.max ?? 5,
    idle_timeout: options.idleSeconds ?? 20,
    connect_timeout: 10,
    prepare: false, // compatible avec les répartiteurs de connexions (Hyperdrive, PgBouncer)
    onnotice: () => {},
    connection: { application_name: options.application ?? "loi-claire" },
  });
}
