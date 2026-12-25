import { canOnContent } from "./rules.ts";
import { EditorialError, _internal, contentScope, type Ctx } from "./service.ts";

/**
 * Date renvoyée par la base → ISO. Dans le rendu des pages du site, le pilote renvoie les horodatages en TEXTE
 * (constaté sur la version construite) ; ailleurs en objet Date. Les deux formes sont acceptées.
 */
const iso = (v: Date | string): string => new Date(v).toISOString();


/**
 * Retrait d'une fiche de Lawgan (migration 0011). La fiche reste publiée sur le site : seul Lawgan cesse de la lire.
 *  - retirer : toute personne qui peut signaler une fiche (content.flag) dans son périmètre ;
 *  - remettre en service : seulement une personne qui peut valider (content.validate).
 * Le journal est en ajout seul ; la base revérifie la permission et l'auteur (trigger), le service ne fait que précéder.
 */
const { write, audit, deny } = _internal;

export interface LawganExclusionEvent { action: "exclude" | "restore"; reason: string; at: string; actorName: string | null; reportId: string | null }
export interface LawganExclusionState { contentId: string; excluded: boolean; history: LawganExclusionEvent[] }

const reasonOf = (r: string) => {
  const t = r.trim();
  if (t.length < 5 || t.length > 2000) throw new EditorialError("invalid", "Motif : 5 à 2 000 caractères");
  return t;
};

async function record(ctx: Ctx, contentId: string, action: "exclude" | "restore", reason: string, reportId: string | null) {
  const scope = await contentScope(ctx.sql, contentId);
  const needed = action === "exclude" ? "content.flag" : "content.validate";
  if (!canOnContent(ctx.principal, needed, scope)) return deny(ctx, needed, "legal_content", contentId);
  const why = reasonOf(reason);
  await write(ctx, (tx) => tx`insert into content.lawgan_exclusions (content_id, action, reason, report_id, actor_id)
    values (${contentId}, ${action}, ${why}, ${reportId}, ${ctx.principal.userId})`);
  await audit(ctx, action === "exclude" ? "lawgan.excluded" : "lawgan.restored", "legal_content", contentId, { action });
}

export const excludeFromLawgan = (ctx: Ctx, contentId: string, reason: string, reportId: string | null = null) => record(ctx, contentId, "exclude", reason, reportId);
export const restoreToLawgan = (ctx: Ctx, contentId: string, reason: string) => record(ctx, contentId, "restore", reason, null);

/** État et historique de retrait d'une fiche (lecture réservée à qui peut signaler dans le périmètre). */
export async function lawganExclusion(ctx: Ctx, contentId: string): Promise<LawganExclusionState> {
  const scope = await contentScope(ctx.sql, contentId);
  if (!canOnContent(ctx.principal, "content.flag", scope)) return deny(ctx, "content.flag", "legal_content", contentId);
  const rows = await ctx.sql<{ action: "exclude" | "restore"; reason: string; created_at: Date | string; name: string | null; report_id: string | null }[]>`
    select e.action, e.reason, e.created_at, nullif(u.name, '') as name, e.report_id
    from content.lawgan_exclusions e left join private.users u on u.id = e.actor_id
    where e.content_id = ${contentId} order by e.created_at desc, e.id desc`;
  const history = rows.map((r) => ({ action: r.action, reason: r.reason, at: iso(r.created_at), actorName: r.name, reportId: r.report_id }));
  return { contentId, excluded: history[0]?.action === "exclude", history };
}

/** Fiches actuellement retirées de Lawgan, limitées aux pays où la personne peut signaler. */
export async function lawganExcludedContents(ctx: Ctx): Promise<{ contentId: string; slug: string; country: string; since: string; reason: string }[]> {
  const rows = await ctx.sql<{ content_id: string; slug: string; iso2: string; country_id: string; jurisdiction_ids: string[]; created_at: Date | string; reason: string }[]>`
    select distinct on (e.content_id) e.content_id, c.slug, co.iso2, c.country_id, content.content_jurisdiction_ids(c.id) as jurisdiction_ids,
           e.created_at, e.reason, e.action
    from content.lawgan_exclusions e join content.legal_contents c on c.id = e.content_id join content.countries co on co.id = c.country_id
    order by e.content_id, e.created_at desc, e.id desc`;
  return rows
    .filter((r) => (r as unknown as { action: string }).action === "exclude")
    .filter((r) => canOnContent(ctx.principal, "content.flag", { countryId: r.country_id, jurisdictionIds: r.jurisdiction_ids }))
    .map((r) => ({ contentId: r.content_id, slug: r.slug, country: r.iso2, since: iso(r.created_at), reason: r.reason }));
}
