"use client";
import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";

/** Champ de formulaire accessible : libellé visible, aide et erreur reliées par aria-describedby. */
export function Field(props: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string | null }) {
  const { label, hint, error, id: idProp, ...input } = props;
  const auto = useId();
  const id = idProp ?? auto;
  const describedBy = [hint ? `${id}-aide` : null, error ? `${id}-erreur` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}{input.required ? null : null}</label>
      {hint ? <p id={`${id}-aide`} className="hint">{hint}</p> : null}
      <input id={id} aria-describedby={describedBy} aria-invalid={error ? true : undefined} {...input} />
      {error ? <p id={`${id}-erreur`} className="field-error" role="alert">{error}</p> : null}
    </div>
  );
}

export function PasswordField(props: Omit<Parameters<typeof Field>[0], "type"> & { showLabel: string }) {
  const { showLabel, ...rest } = props;
  const [show, setShow] = useState(false);
  const id = useId();
  return (
    <div>
      <Field {...rest} type={show ? "text" : "password"} />
      <div className="check small">
        <input id={id} type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
        <label htmlFor={id}>{showLabel}</label>
      </div>
    </div>
  );
}

export function Check({ label, children, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string; children?: ReactNode }) {
  const id = useId();
  return (
    <div className="check">
      <input id={id} type="checkbox" {...input} />
      <label htmlFor={id}>{label}{children}</label>
    </div>
  );
}

/** Message d'état annoncé aux lecteurs d'écran (succès : status, erreur : alert). */
export function Notice({ kind, children }: { kind: "ok" | "error" | "info"; children: ReactNode }) {
  return <div className={`alert alert-${kind}`} role={kind === "error" ? "alert" : "status"}>{children}</div>;
}

/**
 * Bouton d'envoi avec état : « Un instant… » pendant l'envoi, puis, SEULEMENT après la réponse réelle du serveur,
 * `doneLabel` (ex. « Enregistré ») le temps que l'annonce s'affiche. L'état n'apparaît jamais avant la confirmation.
 */
export function Submit({ busy, label, busyLabel, variant = "primary", done = false, doneLabel }: { busy: boolean; label: string; busyLabel: string; variant?: "primary" | "danger" | "secondary"; done?: boolean; doneLabel?: string }) {
  const state = busy ? " is-busy" : done && doneLabel ? " is-done" : "";
  return (
    <button type="submit" className={`btn btn-${variant} btn-state${state}`} disabled={busy} aria-busy={busy}>
      {busy ? <><span className="btn-dots" aria-hidden="true"><span /><span /><span /></span>{busyLabel}</> : done && doneLabel ? <><span className="btn-check" aria-hidden="true" />{doneLabel}</> : label}
    </button>
  );
}
