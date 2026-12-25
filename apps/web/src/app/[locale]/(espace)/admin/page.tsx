import Link from "next/link";
import { activeGrants, can, mfaSetupRequired, rankFor } from "@loi-claire/auth";
import { ROLES } from "@loi-claire/db/rbac";
import { opsMessages } from "@/i18n";
import { AdminPanel } from "@/components/admin-panel";
import { lc } from "@/lib/auth";
import { metaTitle, pageSetup, requireUser } from "@/lib/page";
import { href, accountHref } from "@/lib/routes";

export const generateMetadata = metaTitle((t) => t.admin.title);

/** Administration : l'accès et chaque action sont vérifiés côté serveur ; cette page n'affiche que ce qui est permis. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await pageSetup(params);
  const me = await requireUser(locale, href(locale, "admin"));
  const hasAdminRole = me.principal.grants.some((g) => g.permissions.has("admin.access"));
  if (hasAdminRole && mfaSetupRequired(me.principal)) {
    return (<><h1>{t.admin.title}</h1><div className="alert alert-error" role="alert">{t.admin.mfaFirst} <Link href={accountHref(locale, "mfa")}>{t.account.mfaActivate}</Link></div></>);
  }
  const grants = activeGrants(me.principal).filter((g) => g.permissions.has("admin.access"));
  if (!grants.length) return (<><h1>{t.admin.title}</h1><div className="alert alert-error" role="alert">{t.admin.forbidden}</div></>);
  const canList = grants.some((g) => g.permissions.has("users.read"));
  const countries = (await lc().sql<{ id: string; iso2: string; names: Record<string, string> }[]>`
    select id, iso2, names from content.countries order by iso2`).map((c) => ({ id: c.id, iso2: c.iso2, name: c.names[locale] ?? c.names.fr ?? c.iso2 }));
  // Rôles proposés : ceux qu'on pourrait attribuer quelque part (le serveur revérifie pays et rang à chaque action).
  const assignable = ROLES.filter((r) => r.assignable && (r.scope === "global"
    ? grants.some((g) => g.scope === "global" && g.permissions.has("roles.assign")) && rankFor(me.principal, null) > r.rank
    : countries.some((c) => can(me.principal, "roles.assign", { countryId: c.id }) && rankFor(me.principal, c.id) > r.rank))).map((r) => r.key);
  return (
    <>
      <h1>{t.admin.title}</h1>
      {can(me.principal, "operations.manage") ? <p><Link href={href(locale, "admin", "exploitation")}>{opsMessages(locale).admin.link}</Link></p> : null}
      {canList ? (
        <AdminPanel t={t} locale={locale} countries={countries} assignable={assignable} canResetMfa={can(me.principal, "users.reset_mfa")} meId={me.user.id} />
      ) : <div className="alert alert-error" role="alert">{t.admin.forbidden}</div>}
    </>
  );
}
