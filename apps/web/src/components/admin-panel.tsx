"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Locale, Messages } from "@/i18n";
import { get, post } from "./client";
import { Notice } from "./ui";

interface Row { id: string; email: string; name: string; status: string; twoFactorEnabled: boolean; roles: { id: string; role: string; countryId: string | null }[] }
interface Country { id: string; iso2: string; name: string }

/**
 * Interface d'administration minimale. Elle ne décide de RIEN : chaque action est revérifiée côté serveur
 * (pays, rang, second facteur, jamais sur soi-même). Un refus serveur s'affiche tel quel.
 */
export function AdminPanel({ t, countries, assignable, canResetMfa, meId }: {
  t: Messages; locale: Locale; countries: Country[]; assignable: string[]; canResetMfa: boolean; meId: string;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  /** Retirer un rôle ferme les sessions de la personne : toujours confirmé, jamais en un seul clic. */
  const [revoking, setRevoking] = useState<string | null>(null);
  const load = useCallback(() => get("/api/admin/utilisateurs").then((r) => setRows(r.status === 200 ? (r.json!.users as Row[]) : [])), []);
  useEffect(() => { void load(); }, [load]);
  const done = async (status: number) => { setMsg(status === 200 ? { kind: "ok", text: t.admin.done } : { kind: "error", text: status === 403 ? t.admin.denied : t.common.genericError }); await load(); };
  const cname = (id: string | null) => countries.find((c) => c.id === id)?.iso2 ?? "";
  const roleName = (k: string) => (t.admin.roleNames as Record<string, string>)[k] ?? k;
  const statusName = (k: string) => (t.admin.statusNames as Record<string, string>)[k] ?? k;
  const v = (e: FormEvent<HTMLFormElement>, n: string) => (new FormData(e.currentTarget).get(n) ?? "").toString();

  if (!rows) return <p role="status">{t.common.loading}</p>;
  return (
    <div className="stack">
      {msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}
      <ul className="cards" aria-label={t.admin.users}>
        {rows.map((u) => (
          <li key={u.id} className="card">
            <p className="card-title">{u.email}</p>
            <dl className="meta">
              <dt>{t.admin.status}</dt><dd>{statusName(u.status)}{u.twoFactorEnabled ? " · 2FA" : ""}</dd>
              <dt>{t.admin.roles}</dt>
              <dd>
                {u.roles.length ? (
                  <ul className="inline-list">
                    {u.roles.map((r) => (
                      <li key={r.id}>
                        {roleName(r.role)}{r.countryId ? ` (${cname(r.countryId)})` : ""}{" "}
                        {u.id === meId ? null : revoking === r.id ? (
                          <span role="group" aria-label={`${roleName(r.role)} — ${u.email}`} className="confirm-inline">
                            <span role="status">{t.admin.revokeAsk}</span>{" "}
                            <button type="button" className="btn btn-danger btn-sm" onClick={async () => { setRevoking(null); await done((await post(`/api/admin/roles/${r.id}`)).status); }}>{t.admin.revokeYes}</button>{" "}
                            <button type="button" className="btn btn-secondary btn-sm" autoFocus onClick={() => setRevoking(null)}>{t.common.cancel}</button>
                          </span>
                        ) : <button type="button" className="btn btn-link" onClick={() => setRevoking(r.id)}>{t.admin.revoke}<span className="visually-hidden"> {roleName(r.role)} — {u.email}</span></button>}
                      </li>
                    ))}
                  </ul>
                ) : t.admin.none}
              </dd>
            </dl>
            {u.id === meId ? null : (
              <details>
                <summary>{t.admin.actions}<span className="visually-hidden"> — {u.email}</span></summary>
                <form className="form" onSubmit={async (e) => { e.preventDefault(); await done((await post(`/api/admin/utilisateurs/${u.id}/statut`, { status: u.status === "active" ? "suspended" : "active", reason: v(e, "reason") })).status); }}>
                  <div className="field"><label htmlFor={`r-${u.id}`}>{t.admin.reason}</label><input id={`r-${u.id}`} name="reason" required maxLength={500} /></div>
                  <button type="submit" className={u.status === "active" ? "btn btn-danger" : "btn btn-secondary"}>{u.status === "active" ? t.admin.suspend : t.admin.reactivate}</button>
                </form>
                {assignable.length ? (
                  <form className="form" onSubmit={async (e) => { e.preventDefault(); await done((await post(`/api/admin/utilisateurs/${u.id}/roles`, { role: v(e, "role"), countryId: v(e, "countryId") || null })).status); }}>
                    <fieldset>
                      <legend>{t.admin.assign}</legend>
                      <div className="field"><label htmlFor={`role-${u.id}`}>{t.admin.role}</label>
                        <select id={`role-${u.id}`} name="role">{assignable.map((k) => <option key={k} value={k}>{roleName(k)}</option>)}</select></div>
                      <div className="field"><label htmlFor={`c-${u.id}`}>{t.admin.country}</label>
                        <select id={`c-${u.id}`} name="countryId"><option value="">{t.admin.none}</option>{countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                      <button type="submit" className="btn btn-secondary">{t.admin.assign}</button>
                    </fieldset>
                  </form>
                ) : null}
                {canResetMfa && u.twoFactorEnabled ? (
                  <form className="form" onSubmit={async (e) => { e.preventDefault(); await done((await post(`/api/admin/utilisateurs/${u.id}/double-authentification`, { reason: v(e, "reason"), identityCheckRef: v(e, "ref") })).status); }}>
                    <fieldset>
                      <legend>{t.admin.resetMfa}</legend>
                      <div className="field"><label htmlFor={`mr-${u.id}`}>{t.admin.reason}</label><input id={`mr-${u.id}`} name="reason" required minLength={10} maxLength={150} /></div>
                      <div className="field"><label htmlFor={`mi-${u.id}`}>{t.admin.identityRef}</label><input id={`mi-${u.id}`} name="ref" required minLength={3} maxLength={40} /></div>
                      <button type="submit" className="btn btn-danger">{t.admin.resetMfa}</button>
                    </fieldset>
                  </form>
                ) : null}
              </details>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
