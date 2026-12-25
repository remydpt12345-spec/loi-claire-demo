"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Locale, Messages, OpsMessages } from "@/i18n";
import { post } from "./client";
import { Check, Field, Notice, PasswordField, Submit } from "./ui";
import { href } from "@/lib/routes";

type P = { t: Messages; locale: Locale };
const val = (e: FormEvent<HTMLFormElement>, name: string) => (new FormData(e.currentTarget).get(name) ?? "").toString();

export function SignUpForm({ t, locale, ops, invitation = false, demo }: P & { ops: OpsMessages["signUp"]; invitation?: boolean; demo?: { hint: string; refused: string; inbox: string; address: string } }) {
  const codeRef = useRef<HTMLDivElement>(null);
  // Le code arrive après « # » : le navigateur ne l'envoie jamais au serveur web. Il est retiré de l'adresse aussitôt lu.
  useEffect(() => {
    const code = invitation ? new URLSearchParams(window.location.hash.slice(1)).get("invitation") : null;
    const input = codeRef.current?.querySelector("input");
    if (!code || !input) return;
    input.value = code;
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [invitation]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("terms") !== "on" || f.get("privacy") !== "on") return setError(t.signUp.consentRequired);
    setBusy(true); setError(null);
    const r = await post("/api/auth/sign-up/email", {
      name: val(e, "name"), email: val(e, "email"), password: val(e, "password"), preferredLanguage: locale,
      acceptTerms: true, acceptPrivacy: true, productEmails: f.get("productEmails") === "on", ...(invitation ? { invitation: val(e, "invitation").trim() } : {}),
      callbackURL: href(locale, "verify"),
    });
    setBusy(false);
    if (r.status === 200) return setDone(true);
    setError(r.status === 429 ? t.common.tooMany : r.json?.code === "INVITATION_REQUIRED" ? ops.refused : r.json?.code === "SIGN_UP_SUSPENDED" ? ops.suspended : r.json?.code === "PASSWORD_TOO_SHORT" ? t.common.passwordRules : demo && r.json?.code === "DEMO_EMAIL_ONLY" ? demo.refused : t.common.genericError);
  }
  if (done) return <><Notice kind="ok">{t.signUp.done}</Notice>{demo ? <p><a href={`${href(locale, "demo")}#courriels`} className="btn btn-primary">{demo.inbox}</a></p> : null}</>;
  return (
    <form onSubmit={onSubmit} noValidate={false} className="form">
      {error ? <Notice kind="error">{error}</Notice> : null}
      {invitation ? <div ref={codeRef}><Field label={ops.code} hint={ops.codeHint} name="invitation" autoComplete="off" spellCheck={false} required /></div> : null}
      <Field label={t.common.name} name="name" autoComplete={demo ? "off" : "nickname"} required maxLength={100} />
      <Field label={t.common.email} name="email" type="email" autoComplete={demo ? "off" : "email"} defaultValue={demo?.address} hint={demo?.hint} required />
      <PasswordField label={t.common.password} name="password" autoComplete="new-password" required minLength={12} maxLength={128} hint={t.common.passwordRules} showLabel={t.common.showPassword} />
      <fieldset className="consents">
        <legend className="visually-hidden">{t.signUp.title}</legend>
        <Check label={t.signUp.terms} name="terms" required />
        <p className="small"><Link href={href(locale, "terms")}>{t.signUp.termsLink}</Link></p>
        <Check label={t.signUp.privacy} name="privacy" required />
        <p className="small"><Link href={href(locale, "privacy")}>{t.signUp.privacyLink}</Link></p>
        <Check label={t.signUp.productEmails} name="productEmails" />
      </fieldset>
      <Submit busy={busy} label={t.signUp.title} busyLabel={t.common.loading} />
    </form>
  );
}

export function ResendVerification({ t, locale, email }: P & { email?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error" | "limited">("idle");
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState("busy");
    const r = await post("/api/auth/send-verification-email", { email: val(e, "email"), callbackURL: href(locale, "verify") });
    setState(r.status === 200 ? "done" : r.status === 429 ? "limited" : "error");
  }
  if (state === "done") return <Notice kind="ok">{t.signIn.resent}</Notice>;
  return (
    <form onSubmit={onSubmit} className="form">
      {state === "error" || state === "limited" ? <Notice kind="error">{state === "limited" ? t.common.tooMany : t.common.genericError}</Notice> : null}
      <Field label={t.common.email} name="email" type="email" autoComplete="email" required defaultValue={email} />
      <Submit busy={state === "busy"} label={t.signIn.resend} busyLabel={t.common.loading} variant="secondary" />
    </form>
  );
}

export function SignInForm({ t, locale, next }: P & { next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverified] = useState<string | null>(null);
  const [step, setStep] = useState<"password" | "totp" | "backup">("password");
  const router = useRouter();
  const done = () => { router.push(next); router.refresh(); };

  async function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null); setUnverified(null);
    const email = val(e, "email");
    const r = await post("/api/auth/sign-in/email", { email, password: val(e, "password") });
    setBusy(false);
    if (r.status === 200 && r.json?.twoFactorRedirect) return setStep("totp");
    if (r.status === 200) return done();
    if (r.status === 403 && r.json?.code === "EMAIL_NOT_VERIFIED") { setUnverified(email); return setError(t.signIn.unverified); }
    if (r.status === 429) return setError(r.json?.code === "ACCOUNT_TEMPORARILY_LOCKED" ? t.signIn.locked : t.common.tooMany);
    if (r.status === 401) return setError(t.signIn.invalid);
    setError(t.signIn.refused);
  }

  async function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null);
    const code = val(e, "code").replace(/\s/g, "");
    const r = await post(step === "totp" ? "/api/auth/two-factor/verify-totp" : "/api/auth/two-factor/verify-backup-code", { code });
    setBusy(false);
    if (r.status === 200) return done();
    setError(r.status === 429 ? t.common.tooMany : r.status === 401 || r.status === 400 ? t.signIn.badCode : t.signIn.refused);
  }

  if (step !== "password") {
    return (
      <form onSubmit={onCode} className="form" key={step}>
        <h2>{t.signIn.mfaTitle}</h2>
        <p>{t.signIn.mfaIntro}</p>
        {error ? <Notice kind="error">{error}</Notice> : null}
        {step === "totp"
          ? <Field label={t.signIn.code} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus />
          : <Field label={t.signIn.backupCode} name="code" autoComplete="off" required autoFocus />}
        <Submit busy={busy} label={t.common.submit} busyLabel={t.common.loading} />
        <button type="button" className="btn btn-link" onClick={() => { setError(null); setStep(step === "totp" ? "backup" : "totp"); }}>
          {step === "totp" ? t.signIn.useBackup : t.signIn.useTotp}
        </button>
      </form>
    );
  }
  return (
    <div>
      <form onSubmit={onPassword} className="form">
        {error ? <Notice kind="error">{error}</Notice> : null}
        <Field label={t.common.email} name="email" type="email" autoComplete="username" required />
        <PasswordField label={t.common.password} name="password" autoComplete="current-password" required showLabel={t.common.showPassword} />
        <Submit busy={busy} label={t.signIn.title} busyLabel={t.common.loading} />
      </form>
      {unverifiedEmail ? <ResendVerification t={t} locale={locale} email={unverifiedEmail} /> : null}
    </div>
  );
}

export function ForgotForm({ t, locale }: P) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error" | "limited">("idle");
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState("busy");
    const r = await post("/api/auth/request-password-reset", { email: val(e, "email"), redirectTo: href(locale, "reset") });
    setState(r.status === 200 ? "done" : r.status === 429 ? "limited" : "error");
  }
  if (state === "done") return <Notice kind="ok">{t.forgot.done}</Notice>;
  return (
    <form onSubmit={onSubmit} className="form">
      {state === "error" || state === "limited" ? <Notice kind="error">{state === "limited" ? t.common.tooMany : t.common.genericError}</Notice> : null}
      <Field label={t.common.email} name="email" type="email" autoComplete="email" required />
      <Submit busy={state === "busy"} label={t.common.submit} busyLabel={t.common.loading} />
    </form>
  );
}

export function ResetForm({ t, locale, token }: P & { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const pw = val(e, "password");
    // Confirmation différente : l'erreur s'affiche sous le champ de confirmation.
    if (pw !== val(e, "confirm")) return setMismatch(t.reset.mismatch);
    setBusy(true); setError(null); setMismatch(null);
    const r = await post("/api/auth/reset-password", { token, newPassword: pw });
    setBusy(false);
    if (r.status === 200) return setDone(true);
    setError(r.status === 429 ? t.common.tooMany : r.json?.code === "PASSWORD_TOO_SHORT" ? t.common.passwordRules : t.reset.bad);
  }
  if (done) return <Notice kind="ok">{t.reset.done} <Link href={href(locale, "signIn")}>{t.signIn.title}</Link></Notice>;
  return (
    <form onSubmit={onSubmit} className="form">
      {error ? <Notice kind="error">{error}</Notice> : null}
      <PasswordField label={t.reset.newPassword} name="password" autoComplete="new-password" required minLength={12} maxLength={128} hint={t.common.passwordRules} showLabel={t.common.showPassword} />
      <Field label={t.reset.confirm} name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={128} error={mismatch} onInput={() => setMismatch(null)} />
      <Submit busy={busy} label={t.common.save} busyLabel={t.common.loading} />
    </form>
  );
}

export function SignOutButton({ t, locale, everywhere = false }: P & { everywhere?: boolean }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function onClick() {
    setBusy(true);
    await post(everywhere ? "/api/auth/revoke-sessions" : "/api/auth/sign-out");
    router.push(href(locale, "signIn"));
    router.refresh();
  }
  return (
    <button type="button" className={everywhere ? "btn btn-danger" : "btn btn-secondary"} onClick={onClick} disabled={busy} aria-busy={busy}>
      {busy ? t.common.loading : everywhere ? t.security.everywhere : t.nav.signOut}
    </button>
  );
}
