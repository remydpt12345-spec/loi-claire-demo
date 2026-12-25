import type { Sql, TransactionSql } from "postgres";

export type Tx = TransactionSql;

/**
 * Exécute `fn` dans une transaction faite AU NOM d'une personne : la base lit `lc.actor` pour vérifier, à chaque
 * changement de statut, de texte ou de citation, que cette personne détient la permission requise pour le pays et
 * les juridictions de la fiche, et pour l'inscrire dans l'historique. Le réglage ne vit que le temps de la transaction.
 */
export async function asActor<T>(sql: Sql, actorId: string, fn: (tx: Tx) => Promise<T>, note?: string): Promise<T> {
  return (await sql.begin(async (tx) => {
    await tx`select set_config('lc.actor', ${actorId}, true)`;
    await tx`select set_config('lc.note', ${note ?? ""}, true)`;
    return fn(tx);
  })) as T;
}

/** Points de la liste de contrôle juridique avant publication (miroir de private.checklist_keys()). */
export const CHECKLIST_KEYS = [
  "references", "territory", "temporal_validity", "conditions", "exceptions", "deadlines",
  "transitional_provisions", "sources_consistency", "clarity", "translation_quality",
] as const;
export type ChecklistKey = (typeof CHECKLIST_KEYS)[number];
export type Checklist = Record<ChecklistKey, "ok" | "na" | "ko">;
