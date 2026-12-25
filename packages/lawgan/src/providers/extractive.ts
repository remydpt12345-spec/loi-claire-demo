import type { Draft, DraftClaim } from "../verify.ts";
import type { Passage } from "../types.ts";

/**
 * Mode EXTRACTIF (aucune IA, coût nul) : la réponse est composée des phrases mêmes de la fiche validée la plus
 * pertinente, rangées dans les sections A–J. C'est le mode par défaut tant qu'aucun fournisseur n'est configuré,
 * et le repli quand le budget est atteint ou que les fournisseurs sont en panne. Il passe par la même vérification.
 */
const MAP: Record<string, DraftClaim["section"]> = {
  rule: "rule", conditions: "conditions", exceptions: "exceptions", rights_obligations: "rights", procedure: "steps", deadlines: "deadlines",
  documents_needed: "documents", competent_bodies: "documents", evidence: "documents", costs: "options", help: "documents",
};

export function extractiveDraft(passages: Passage[], perSection = 3): Draft {
  const claims: DraftClaim[] = [];
  const count = new Map<string, number>();
  // Une seule fiche (la plus pertinente) : on ne mélange pas les fiches dans une réponse sans modèle.
  for (const p of passages.filter((x) => x.entry === 0)) {
    const section = MAP[p.section];
    if (!section) continue;
    const n = count.get(section) ?? 0;
    if (n >= perSection) continue;
    count.set(section, n + 1);
    claims.push({ section, text: p.text, nature: "rule", cites: [p.id] });
  }
  return { facts: [], missing: [], hypotheses: [], claims, needsProfessional: false };
}
