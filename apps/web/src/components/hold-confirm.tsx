"use client";
import { useEffect, useId, useRef, useState } from "react";
import { HOLD_MS, CONFIRM_GUARD_MS, holdReducer, initialHold, remainingHold, type HoldEvent, type HoldState } from "@/lib/hold-machine";

export interface HoldTexts {
  /** Consigne visible sous le bouton. */ hint: string;
  /** Affiché et annoncé quand l'appui a été relâché trop tôt. */ tooShort: string;
  /** Annoncé pendant l'appui. */ holding: string;
  /** Bouton secondaire : confirmation sans maintenir (lecteur d'écran, difficulté motrice). */ alt: string;
  /** Question de l'étape de confirmation. */ question: string;
  /** Bouton de l'étape de confirmation. */ confirm: string;
  cancel: string;
}

/**
 * Suppression DÉFINITIVE : appui continu d'au moins 1 seconde (souris, doigt, Entrée ou Espace maintenue), ou étape de
 * confirmation distincte. Toute la logique (durée, annulations, envoi unique) est dans `lib/hold-machine.ts`.
 * `onConfirm` renvoie `false` si rien n'a été envoyé (ex. champ obligatoire vide) : le bouton redevient utilisable.
 * Quand `busy` repasse à faux sans que la page change (refus du serveur), le bouton redevient utilisable.
 */
export function HoldConfirm({ label, texts, onConfirm, busy = false, testId, className = "btn btn-danger" }: {
  label: string; texts: HoldTexts; onConfirm: () => boolean | void; busy?: boolean; testId?: string; className?: string;
}) {
  const [state, setState] = useState<HoldState>(initialHold);
  const ref = useRef<HoldState>(initialHold);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [guardDoneFor, setGuardDoneFor] = useState(-1);
  const altBtn = useRef<HTMLButtonElement>(null);
  const hintId = useId();
  const wasBusy = useRef(busy);

  const stopTimer = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const dispatch = (e: HoldEvent) => {
    if (busy && e.type !== "reset" && e.type !== "cancel") return;
    const r = holdReducer(ref.current, e);
    ref.current = r.state;
    setState(r.state);
    if (r.state.phase !== "holding") stopTimer();
    if (r.fire && onConfirm() === false) dispatch({ type: "reset" });
  };
  const schedule = () => {
    stopTimer();
    timer.current = setTimeout(function check() {
      dispatch({ type: "tick", now: performance.now() });
      if (ref.current.phase === "holding") timer.current = setTimeout(check, Math.max(remainingHold(ref.current, performance.now()), 1));
    }, HOLD_MS);
  };
  const press = () => { dispatch({ type: "press", now: performance.now() }); if (ref.current.phase === "holding") schedule(); };
  const release = () => dispatch({ type: "release", now: performance.now() });
  const cancel = () => dispatch({ type: "cancel" });

  useEffect(() => () => stopTimer(), []);
  // Refus du serveur (busy repasse à faux sans changement de page) : le bouton redevient utilisable.
  useEffect(() => {
    if (wasBusy.current && !busy && ref.current.phase === "fired") dispatch({ type: "reset" });
    wasBusy.current = busy;
  });
  // Étape de confirmation : le bouton « Confirmer » reste inactif pendant CONFIRM_GUARD_MS.
  useEffect(() => {
    if (state.phase !== "confirming") return;
    const opened = state.openedAt;
    const g = setTimeout(() => setGuardDoneFor(opened), CONFIRM_GUARD_MS);
    return () => clearTimeout(g);
  }, [state.phase, state.openedAt]);
  const guarded = state.phase === "confirming" && guardDoneFor !== state.openedAt; // inactif dès le premier affichage

  const holding = state.phase === "holding";
  const isKey = (k: string) => k === "Enter" || k === " ";
  const status = holding ? texts.holding : state.tooShort ? texts.tooShort : "";

  return (
    <span className="hold-confirm">
      <button
        type="button" className={`${className} hold-btn${holding ? " is-holding" : ""}`}
        data-testid={testId} data-phase={state.phase} aria-describedby={hintId} aria-disabled={busy || undefined}
        onPointerDown={(e) => { if (e.button === 0) press(); }}
        onPointerUp={release} onPointerLeave={cancel} onPointerCancel={cancel}
        onKeyDown={(e) => {
          if (e.key === "Escape") { if (ref.current.phase === "holding") { e.preventDefault(); cancel(); } return; }
          if (!isKey(e.key)) return;
          e.preventDefault(); // pas de « clic » clavier : seul l'appui maintenu compte
          if (!e.repeat) press();
        }}
        onKeyUp={(e) => { if (isKey(e.key)) { e.preventDefault(); release(); } }}
        onClick={(e) => e.preventDefault()} // un clic simple ou double ne supprime jamais rien
        onBlur={() => { if (ref.current.phase === "holding") cancel(); }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="hold-fill" aria-hidden="true" />
        <span className="hold-label">{label}</span>
      </button>
      <span id={hintId} className={`hold-hint${state.tooShort ? " is-warning" : ""}`}>{state.tooShort ? texts.tooShort : texts.hint}</span>
      <span className="visually-hidden" aria-live="polite">{status}</span>
      {state.phase === "confirming" ? (
        <span className="hold-step" role="group" aria-label={texts.question}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); cancel(); altBtn.current?.focus(); } }}>
          <span className="hold-question">{texts.question}</span>
          <span className="hold-actions">
            {/* Le focus va sur « Annuler » : une touche Entrée de trop n'efface rien. */}
            <button type="button" className="btn btn-secondary btn-sm" autoFocus onClick={() => { cancel(); requestAnimationFrame(() => altBtn.current?.focus()); }}>{texts.cancel}</button>
            <button type="button" className="btn btn-danger btn-sm" data-testid={testId ? `${testId}-confirmer` : undefined}
              aria-disabled={guarded || busy || undefined}
              onClick={() => { if (!guarded) dispatch({ type: "confirm", now: performance.now() }); }}>{texts.confirm}</button>
          </span>
        </span>
      ) : (
        <button type="button" ref={altBtn} className="btn-link hold-alt" data-testid={testId ? `${testId}-autre` : undefined}
          onClick={() => dispatch({ type: "openConfirm", now: performance.now() })}>{texts.alt}</button>
      )}
    </span>
  );
}
