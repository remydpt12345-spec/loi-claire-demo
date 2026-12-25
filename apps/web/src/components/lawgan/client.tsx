"use client";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { post } from "@/components/client";
import { HoldConfirm, type HoldTexts } from "@/components/hold-confirm";

/**
 * Parties interactives de Lawgan. Chaque formulaire fonctionne SANS JavaScript (envoi classique, réponse affichée au
 * rechargement). Avec JavaScript, l'envoi passe par le flux SSE : on affiche les ÉTAPES (« je cherche », « je vérifie »),
 * puis on recharge la conversation dès que la réponse ENTIÈRE et vérifiée est enregistrée.
 * Aucun texte de conversation n'est gardé côté navigateur en dehors de la page affichée.
 */
export interface SendText {
  sending: string; phaseNote: string; generic: string; tooLong: string; ackRequired: string; notFound: string;
  phases: Record<"understanding" | "searching" | "writing" | "verifying", string>;
}

type Phase = keyof SendText["phases"];
/** Ordre RÉEL des étapes envoyées par le serveur (flux SSE `event: phase`). Aucun pourcentage, aucune étape simulée. */
const PHASES: Phase[] = ["understanding", "searching", "writing", "verifying"];

const SendState = createContext<{ busy: boolean; phase: Phase | null; t: SendText } | null>(null);

/**
 * Bouton d'envoi de Lawgan. Sans JavaScript : bouton ordinaire. Pendant l'envoi, il devient une barre à 4 segments qui
 * n'avance QUE lorsque le serveur annonce l'étape suivante ; son texte dit l'étape en cours. En cas d'erreur, il revient
 * à son état initial et le texte saisi reste dans le champ.
 */
export function LawganSubmit({ label, testId }: { label: string; testId?: string }) {
  const s = useContext(SendState);
  const busy = s?.busy ?? false;
  const reached = s?.phase ? PHASES.indexOf(s.phase) : -1;
  return (
    <button type="submit" className={busy ? "btn btn-primary lawgan-send is-busy" : "btn btn-primary lawgan-send"} data-testid={testId}
      aria-disabled={busy || undefined} data-step={busy ? reached + 1 : undefined}>
      <span className="lawgan-send-label">{busy && s ? (s.phase ? s.t.phases[s.phase] : s.t.sending) : label}</span>
      {busy ? (
        <span className="phase-bar" aria-hidden="true">
          {PHASES.map((p, i) => <span key={p} className={i < reached ? "is-done" : i === reached ? "is-current" : undefined} />)}
        </span>
      ) : null}
    </button>
  );
}

/** Affiche la conversation à jour. Même adresse (2e message et suivants) : un simple changement d'ancre ne recharge pas. */
function show(url: string) {
  const here = window.location.pathname + window.location.search;
  if (here === url) { window.location.hash = "fin"; window.location.reload(); }
  // Chargement complet voulu : la conversation est rendue côté serveur (même rendu qu'avec le formulaire classique).
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  else window.location.assign(`${url}#fin`);
}

export function LawganForm({ children, t, base, className, testId }: { children: ReactNode; t: SendText; base: string; className?: string; testId?: string }) {
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (busy) { e.preventDefault(); return; }
    const fd = new FormData(e.currentTarget);
    const text = String(fd.get("text") ?? "").trim();
    const action = fd.get("action") === "skip" ? "skip" : undefined;
    if (!text && !action) return;   // le navigateur signale le champ obligatoire
    e.preventDefault();
    if (text.length > 4000) { setError(t.tooLong); return; }
    setBusy(true); setError(""); setPhase(null);
    const body = {
      text, action, locale: fd.get("locale"), conversationId: fd.get("conversationId") || null,
      acknowledged: fd.get("acknowledged") === "on" || fd.get("acknowledged") === "1",
    };
    try {
      const r = await fetch("/api/lawgan/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
      if (r.status === 428) { setError(t.ackRequired); return; }
      if (!r.ok || !r.body) { setError(t.generic); return; }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const ev = /^event: (\w+)/m.exec(chunk)?.[1];
          const data = /^data: (.*)$/m.exec(chunk)?.[1];
          if (!ev || !data) continue;
          const d = JSON.parse(data) as { phase?: Phase; conversationId?: string; code?: string };
          if (ev === "phase" && d.phase) setPhase(d.phase);
          if (ev === "message" && d.conversationId) { show(`${base}?c=${d.conversationId}`); return; }
          if (ev === "error") { setError(d.code === "ACK_REQUIRED" ? t.ackRequired : d.code === "NOT_FOUND" ? t.notFound : t.generic); return; }
        }
      }
      setError(t.generic);
    } catch {
      setError(t.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SendState.Provider value={{ busy, phase, t }}>
      <form method="post" action="/api/lawgan/messages" onSubmit={onSubmit} className={className} data-testid={testId} aria-busy={busy}>
        {children}
        {/* Annonce des étapes aux lecteurs d'écran ; la note reste visible pour tout le monde pendant l'envoi. */}
        <div aria-live="polite" className="lawgan-progress" data-testid="lawgan-progress">
          {busy ? <p><span className="visually-hidden">{phase ? t.phases[phase] : t.sending} </span><span className="cell-sub">{t.phaseNote}</span></p> : null}
        </div>
        {error ? <p className="alert alert-error" role="alert">{error}</p> : null}
      </form>
    </SendState.Provider>
  );
}

export interface ReportText {
  button: string; title: string; explain: string; reason: string; comment: string; send: string; sent: string; cancel: string; already: string;
  reasons: Record<string, string>; generic: string;
}

export function ReportForm({ conversationId, messageId, reported, t }: { conversationId: string; messageId: string; reported: boolean; t: ReportText }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(reported);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  if (done) return <p className="lawgan-reported" data-testid="signalement-envoye">{reported ? t.already : t.sent}</p>;
  if (!open) return <button type="button" className="btn-link" onClick={() => setOpen(true)} data-testid="signaler">{t.button}</button>;
  return (
    <form ref={form} className="lawgan-report" data-testid="signalement" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      setBusy(true);
      const r = await post("/api/lawgan/reports", { conversationId, messageId, reason: fd.get("reason"), comment: fd.get("comment") });
      setBusy(false);
      if (r.status === 200) setDone(true); else setError(t.generic);
    }}>
      <fieldset>
        <legend>{t.title}</legend>
        <p className="cell-sub">{t.explain}</p>
        <label>{t.reason}
          <select name="reason" required defaultValue="">
            <option value="" disabled>—</option>
            {Object.entries(t.reasons).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>{t.comment}<textarea name="comment" maxLength={2000} rows={3} /></label>
        <div className="actions">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{t.send}</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>{t.cancel}</button>
        </div>
        {error ? <p className="alert alert-error" role="alert">{error}</p> : null}
      </fieldset>
    </form>
  );
}

export function DeleteConversation({ id, t, next }: { id: string; t: { button: string; confirm: string; generic: string; hold: HoldTexts }; next: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <HoldConfirm label={t.button} texts={t.hold} busy={busy} testId="supprimer-conversation" className="btn btn-secondary btn-sm"
        onConfirm={() => {
          setBusy(true); setError("");
          void (async () => { try {
            const r = await fetch(`/api/lawgan/conversations/${id}`, { method: "DELETE", credentials: "same-origin" });
            if (r.ok) { window.location.assign(next); return; }
            setError(t.generic);
          } catch { setError(t.generic); }
          setBusy(false); })();
        }} />
      {error ? <p className="alert alert-error" role="alert">{error}</p> : null}
    </>
  );
}

export function PrintButton({ label }: { label: string }) {
  return <button type="button" className="btn btn-primary" onClick={() => window.print()}>{label}</button>;
}
