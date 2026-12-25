import { currentConsents, setProductEmailsConsent } from "@loi-claire/auth";
import { json, privateRoute, readJson } from "@/lib/api";
import { lc } from "@/lib/auth";

export const GET = privateRoute(async (_req, me) => json({ consents: await currentConsents(lc().sql, me.user.id) }));

export const POST = privateRoute(async (req, me) => {
  const { productEmails } = await readJson(req);
  if (typeof productEmails !== "boolean") return json({ code: "INVALID_VALUE" }, 400);
  await setProductEmailsConsent(lc().ctx, me.user.id, productEmails);
  return json({ consents: await currentConsents(lc().sql, me.user.id) });
});
