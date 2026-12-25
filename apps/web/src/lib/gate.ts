import "server-only";
import { betaAllowed } from "@loi-claire/auth";
import { env } from "@loi-claire/config/env";
import { isSuspended } from "@loi-claire/db";
import { lc } from "./auth";
import { needFor, type Need } from "./access";

export const privateBeta = () => env().SITE_ACCESS === "private_beta";

/** Décision pour une demande : entrer, se connecter d'abord, ou accès refusé. Relue en base à chaque fois ; un doute = refus. */
export async function gate(pathname: string, headers: Headers): Promise<"enter" | "sign_in" | "denied"> {
  if (!privateBeta()) return "enter";
  const need: Need = needFor(pathname);
  if (need === "open") return "enter";
  const s = await lc().auth.api.getSession({ headers });
  if (!s) return "sign_in";
  if (need === "signed_in") return "enter";
  return (await isMember(s.user.id)) ? "enter" : "denied";
}

export async function isMember(userId: string): Promise<boolean> {
  return betaAllowed(lc().sql, userId, await isSuspended(lc().sql, "beta"));
}
