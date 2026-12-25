/**
 * Logique de confirmation d'une suppression DÉFINITIVE, sans dépendance au navigateur (testée en unitaire).
 *
 * Deux chemins seulement, tous deux délibérés :
 * 1. Appui continu (souris, doigt, ou touche Entrée/Espace maintenue) d'au moins HOLD_MS. Relâcher avant, sortir du
 *    bouton, Échap, perte du focus ou geste annulé par le système : rien n'est supprimé.
 * 2. « Confirmer sans maintenir » (lecteur d'écran, difficulté motrice) : ouvre une étape de confirmation distincte, dont
 *    le bouton refuse toute activation pendant CONFIRM_GUARD_MS (un double appui ne peut donc pas la traverser).
 * Un clic ou un double clic simple sur le bouton principal ne supprime JAMAIS rien.
 * Une fois déclenchée, la machine est bloquée (« fired ») : aucun second envoi, jusqu'à `reset` après un échec serveur.
 */
export const HOLD_MS = 1000;
export const CONFIRM_GUARD_MS = 800;

export type HoldPhase = "idle" | "holding" | "confirming" | "fired";
export interface HoldState { phase: HoldPhase; startedAt: number; openedAt: number; tooShort: boolean }
export type HoldEvent =
  | { type: "press"; now: number }
  | { type: "release"; now: number }
  | { type: "tick"; now: number }
  | { type: "cancel" }
  | { type: "openConfirm"; now: number }
  | { type: "confirm"; now: number }
  | { type: "reset" };

export const initialHold: HoldState = { phase: "idle", startedAt: 0, openedAt: 0, tooShort: false };

/** Renvoie le nouvel état et `fire: true` UNIQUEMENT au moment exact où la suppression doit partir (une seule fois). */
export function holdReducer(s: HoldState, e: HoldEvent): { state: HoldState; fire: boolean } {
  const keep = { state: s, fire: false };
  if (e.type === "reset") return { state: initialHold, fire: false };
  if (s.phase === "fired") return keep; // déjà envoyé : tout le reste est ignoré
  switch (e.type) {
    case "press":
      return s.phase === "idle" ? { state: { ...initialHold, phase: "holding", startedAt: e.now }, fire: false } : keep;
    case "tick":
    case "release": {
      if (s.phase !== "holding") return keep;
      if (e.now - s.startedAt >= HOLD_MS) return { state: { ...s, phase: "fired", tooShort: false }, fire: true };
      return e.type === "release" ? { state: { ...initialHold, tooShort: true }, fire: false } : keep;
    }
    case "cancel":
      return s.phase === "holding" || s.phase === "confirming" ? { state: initialHold, fire: false } : keep;
    case "openConfirm":
      return s.phase === "idle" ? { state: { ...initialHold, phase: "confirming", openedAt: e.now }, fire: false } : keep;
    case "confirm":
      if (s.phase !== "confirming" || e.now - s.openedAt < CONFIRM_GUARD_MS) return keep;
      return { state: { ...s, phase: "fired" }, fire: true };
  }
}

/** Temps restant avant déclenchement (pour reprogrammer un minuteur réveillé trop tôt). */
export function remainingHold(s: HoldState, now: number): number {
  return s.phase === "holding" ? Math.max(0, HOLD_MS - (now - s.startedAt)) : 0;
}
