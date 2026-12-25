import { handleAuthRequest } from "@loi-claire/auth";
import { lc } from "@/lib/auth";

/** Toutes les routes d'authentification passent par l'enveloppe (origine contrôlée, aucun jeton renvoyé). */
const handle = (req: Request) => handleAuthRequest(lc().auth.handler, req, lc().siteUrl, lc().requiredIpHeader);
export { handle as GET, handle as POST };
