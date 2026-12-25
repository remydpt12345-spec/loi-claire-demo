"use client";
import { useActionState } from "react";
import type { Locale, OpsMessages } from "@/i18n";
import { inviteAction } from "@/app/[locale]/(espace)/admin/exploitation/actions";
import { Check, Field, Notice, Submit } from "./ui";

export function InviteForm({ t, locale, busyLabel, canEmail }: { t: OpsMessages["admin"]; locale: Locale; busyLabel: string; canEmail: boolean }) {
  const [state, action, busy] = useActionState(inviteAction, null);
  return (
    <form action={action} className="form">
      <input type="hidden" name="locale" value={locale} />
      {state?.error ? <Notice kind="error">{t.errors[state.error as keyof typeof t.errors] ?? t.errors.technical}</Notice> : null}
      {state?.bound ? <Notice kind="ok">{t.bound}</Notice> : null}
      {state?.link ? (
        <Notice kind="ok">
          <p>{t.linkReady}</p>
          <p><code className="invite-link" data-testid="lien-invitation">{state.link}</code></p>
          {state.emailed === null || state.emailed === undefined ? null : <p>{state.emailed ? t.emailed : t.notEmailed}</p>}
        </Notice>
      ) : null}
      <Field label={t.email} name="email" type="email" autoComplete="off" required />
      <div className="field">
        <label htmlFor="langue-invitation">{t.language}</label>
        <select id="langue-invitation" name="language" defaultValue={locale}>
          <option value="fr">Français</option><option value="nl">Nederlands</option><option value="en">English</option>
        </select>
      </div>
      {canEmail ? <Check label={t.sendEmail} name="send" /> : null}
      <Submit busy={busy} label={t.invite} busyLabel={busyLabel} />
    </form>
  );
}
