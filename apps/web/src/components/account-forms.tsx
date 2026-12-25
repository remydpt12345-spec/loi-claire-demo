"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import type { Locale, Messages } from "@/i18n";
import { describeAgent, formatDate, get, post } from "./client";
import { Check, Field, Notice, PasswordField, Submit } from "./ui";
import { accountHref } from "@/lib/routes";
import { HoldConfirm } from "./hold-confirm";

type P = { t: Messages; locale: Locale };
const val = (e: FormEvent<HTMLFormElement>, name: string) => (new FormData(e.currentTarget).get(name) ?? "").toString();

export function ProfileForm({ t, name, language }: P & { name: string; language: string }) {
  const [state, setState] = useState<"idle" | "busy" | "ok" | "error">("idle");
  const router = useRouter();
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState("busy");
    const lang = val(e, "preferredLanguage");
    const r = await post("/api/auth/update-user", { name: val(e, "name"), preferredLanguage: lang });
    setState(r.status === 200 ? "ok" : "error");
    if (r.status === 200 && lang !== language) router.push(accountHref(lang as "fr" | "nl" | "en"));
  }
  return (
    <form onSubmit={onSubmit} onInput={() => { if (state === "ok") setState("idle"); }} className="form">
      {state === "ok" ? <Notice kind="ok">{t.common.saved}</Notice> : state === "error" ? <Notice kind="error">{t.common.genericError}</Notice> : null}
      <Field label={t.common.name} name="name" defaultValue={name} required maxLength={100} autoComplete="nickname" />
      <div className="field">
        <label htmlFor="preferredLanguage">{t.account.language}</label>
        <select id="preferredLanguage" name="preferredLanguage" defaultValue={language}>
          <option value="fr">Français</option>
          <option value="nl">Nederlands</option>
          <option value="en">English</option>
        </select>
      </div>
      <Submit busy={state === "busy"} done={state === "ok"} doneLabel={t.common.savedShort} label={t.common.save} busyLabel={t.common.loading} />
    </form>
  );
}

export function ChangePasswordForm({ t }: P) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [currentError, setCurrentError] = useState<string | null>(null);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true); setMsg(null); setCurrentError(null); setDone(false);
    const r = await post("/api/auth/change-password", { currentPassword: val(e, "current"), newPassword: val(e, "password"), revokeOtherSessions: true });
    setBusy(false);
    if (r.status === 200) { form.reset(); setDone(true); return setMsg({ kind: "ok", text: t.security.changed }); }
    // Mot de passe actuel refusé : erreur sous ce champ. Autres refus : en tête du formulaire.
    if (r.status === 400 || r.status === 401) { if (r.json?.code !== "PASSWORD_TOO_SHORT") return setCurrentError(t.security.wrongPassword); }
    setMsg({ kind: "error", text: r.status === 429 ? t.common.tooMany : r.json?.code === "PASSWORD_TOO_SHORT" ? t.common.passwordRules : t.common.genericError });
  }
  return (
    <form onSubmit={onSubmit} className="form">
      {msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}
      <Field label={t.security.current} name="current" type="password" autoComplete="current-password" required error={currentError} onInput={() => setCurrentError(null)} />
      <PasswordField label={t.reset.newPassword} name="password" autoComplete="new-password" required minLength={12} maxLength={128} hint={t.common.passwordRules} showLabel={t.common.showPassword} onInput={() => setDone(false)} />
      <Submit busy={busy} done={done} doneLabel={t.common.savedShort} label={t.security.changePassword} busyLabel={t.common.loading} />
    </form>
  );
}

interface SessionRow { id: string; createdAt: string; updatedAt: string; expiresAt: string; userAgent: string | null; current: boolean }

export function SessionsList({ t, locale }: P) {
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const load = useCallback(() => get("/api/compte/sessions").then((r) => setRows(r.status === 200 ? (r.json!.sessions as SessionRow[]) : [])), []);
  useEffect(() => { void load(); }, [load]);
  async function revoke(id: string) {
    const r = await post("/api/compte/sessions", { id });
    setMsg(r.status === 200 ? { kind: "ok", text: t.sessions.revoked } : { kind: "error", text: t.common.genericError });
    await load();
  }
  async function revokeOthers() {
    const r = await post("/api/auth/revoke-other-sessions");
    setMsg(r.status === 200 ? { kind: "ok", text: t.sessions.revoked } : { kind: "error", text: t.common.genericError });
    await load();
  }
  if (!rows) return <p role="status">{t.common.loading}</p>;
  return (
    <div>
      {msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}
      <ul className="cards" aria-label={t.sessions.title}>
        {rows.map((s) => (
          <li key={s.id} className="card">
            <p className="card-title">{describeAgent(s.userAgent, t.sessions.unknownDevice)}{s.current ? <span className="badge">{t.sessions.current}</span> : null}</p>
            <dl className="meta">
              <dt>{t.sessions.created}</dt><dd>{formatDate(s.createdAt, locale)}</dd>
              <dt>{t.sessions.lastSeen}</dt><dd>{formatDate(s.updatedAt, locale)}</dd>
              <dt>{t.sessions.expires}</dt><dd>{formatDate(s.expiresAt, locale)}</dd>
            </dl>
            {s.current ? null : <button type="button" className="btn btn-secondary" onClick={() => revoke(s.id)}>{t.sessions.revoke}</button>}
          </li>
        ))}
      </ul>
      {rows.length > 1 ? <button type="button" className="btn btn-secondary" onClick={revokeOthers}>{t.sessions.revokeOthers}</button> : null}
    </div>
  );
}

export function MfaPanel({ t, enabled, internal }: P & { enabled: boolean; internal: boolean }) {
  const router = useRouter();
  const [phase, setPhase] = useState<"idle" | "setup" | "done">("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [setup, setSetup] = useState<{ uri: string; secret: string; qr: string; codes: string[] } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  async function start(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null);
    const r = await post("/api/auth/two-factor/enable", { password: val(e, "password") });
    setBusy(false);
    if (r.status !== 200) return setError(r.status === 429 ? t.common.tooMany : t.security.wrongPassword);
    const uri = r.json!.totpURI as string;
    const backupCodes = r.json!.backupCodes as string[];
    const qr = await QRCode.toDataURL(uri, { margin: 1, width: 220, errorCorrectionLevel: "M" });
    setSetup({ uri, secret: new URL(uri).searchParams.get("secret") ?? "", qr, codes: backupCodes });
    setPhase("setup");
  }
  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null);
    const r = await post("/api/auth/two-factor/verify-totp", { code: val(e, "code").replace(/\s/g, "") });
    setBusy(false);
    if (r.status !== 200) return setError(t.signIn.badCode);
    setPhase("done");
  }
  async function regenerate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null); setInfo(null);
    const r = await post("/api/auth/two-factor/generate-backup-codes", { password: val(e, "password") });
    setBusy(false);
    if (r.status !== 200) return setError(r.status === 429 ? t.common.tooMany : t.security.wrongPassword);
    setCodes(r.json!.backupCodes as string[]); setInfo(t.mfa.regenerated);
  }
  async function disable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null); setInfo(null);
    const r = await post("/api/auth/two-factor/disable", { password: val(e, "password") });
    setBusy(false);
    if (r.status === 200) { setInfo(t.mfa.disabled); router.refresh(); return; }
    setError(r.json?.code === "MFA_REQUIRED_FOR_INTERNAL" ? t.mfa.internalLocked : r.status === 429 ? t.common.tooMany : t.security.wrongPassword);
  }

  if (phase === "done") return <Notice kind="ok">{t.mfa.enabled}</Notice>;
  if (phase === "setup" && setup) {
    return (
      <div className="stack">
        <p>{t.mfa.scan}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- image générée localement (data:), aucune requête externe */}
        <img src={setup.qr} alt={t.mfa.qrAlt} width={220} height={220} className="qr" />
        <p><a href={setup.uri}>{t.mfa.openApp}</a></p>
        <p>{t.mfa.key} : <code className="secret">{setup.secret}</code></p>
        <h3>{t.mfa.backupTitle}</h3>
        <p>{t.mfa.backupHelp}</p>
        <ul className="codes">{setup.codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
        <form onSubmit={confirm} className="form">
          {error ? <Notice kind="error">{error}</Notice> : null}
          <Field label={t.signIn.code} hint={t.mfa.confirm} name="code" inputMode="numeric" autoComplete="one-time-code" required />
          <Submit busy={busy} label={t.common.submit} busyLabel={t.common.loading} />
        </form>
      </div>
    );
  }
  if (!enabled) {
    return (
      <div className="stack">
        <p>{t.mfa.off}</p>
        <p className="muted">{t.mfa.why}</p>
        <form onSubmit={start} className="form">
          {error ? <Notice kind="error">{error}</Notice> : null}
          <Field label={t.common.password} hint={t.mfa.passwordFirst} name="password" type="password" autoComplete="current-password" required />
          <Submit busy={busy} label={t.mfa.start} busyLabel={t.common.loading} />
        </form>
      </div>
    );
  }
  return (
    <div className="stack">
      <Notice kind="ok">{t.mfa.on}</Notice>
      {info ? <Notice kind="ok">{info}</Notice> : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {codes ? <ul className="codes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul> : null}
      <section aria-labelledby="mfa-regen">
        <h3 id="mfa-regen">{t.mfa.regenerate}</h3>
        <form onSubmit={regenerate} className="form">
          <Field label={t.common.password} name="password" type="password" autoComplete="current-password" required />
          <Submit busy={busy} label={t.mfa.regenerate} busyLabel={t.common.loading} variant="secondary" />
        </form>
      </section>
      <section aria-labelledby="mfa-off">
        <h3 id="mfa-off">{t.mfa.disable}</h3>
        {internal ? <p>{t.mfa.internalLocked}</p> : (
          <form onSubmit={disable} className="form">
            <Field label={t.common.password} name="password" type="password" autoComplete="current-password" required />
            <Submit busy={busy} label={t.mfa.disable} busyLabel={t.common.loading} variant="danger" />
          </form>
        )}
      </section>
      <p className="muted">{t.mfa.lost}</p>
    </div>
  );
}

export function ConsentToggle({ t, initial }: P & { initial: boolean }) {
  const [value, setValue] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  async function onChange(next: boolean) {
    setValue(next); // affichage immédiat, annulé si le serveur refuse
    const r = await post("/api/compte/consentements", { productEmails: next });
    if (r.status === 200) setMsg(t.common.saved); else { setValue(!next); setMsg(t.common.genericError); }
  }
  return (
    <div>
      <Check label={t.data.productEmails} checked={value} onChange={(e) => onChange(e.target.checked)} />
      <p className="hint">{t.data.consentHistory}</p>
      {msg ? <p role="status" className="small">{msg}</p> : null}
    </div>
  );
}

export function DeleteAccountForm({ t, locale }: P) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null); setFieldError(null);
    const r = await post("/api/auth/delete-user", { password: val(e, "password") });
    if (r.status === 200) { router.push(`/${locale}?compte=supprime`); router.refresh(); return; }
    setBusy(false);
    // Mot de passe refusé : l'erreur se place sous le champ concerné ; les autres refus restent en tête du formulaire.
    if (r.json?.code === "ACCOUNT_HAS_LEGAL_HISTORY") setError(t.data.deleteRefused);
    else if (r.status === 429) setError(t.common.tooMany);
    else if (r.json?.code === "INVALID_PASSWORD") setFieldError(t.security.wrongPassword);
    else setError(t.common.genericError);
  }
  return (
    <form ref={form} onSubmit={onSubmit} className="form">
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Field label={t.common.password} name="password" type="password" autoComplete="current-password" required error={fieldError}
        onInput={() => setFieldError(null)} />
      {/* Irréversible : confirmation par appui long ou double activation (clavier, lecteur d'écran). Entrée dans le champ
          ne supprime jamais directement. */}
      <HoldConfirm label={busy ? t.common.loading : t.data.deleteConfirm} texts={t.common.hold} busy={busy}
        testId="supprimer-compte" onConfirm={() => {
          // Mot de passe vide : le navigateur le signale, rien n'est envoyé, le bouton redevient utilisable.
          const f = form.current;
          if (!f || !f.reportValidity()) return false;
          f.requestSubmit();
        }} />
    </form>
  );
}
