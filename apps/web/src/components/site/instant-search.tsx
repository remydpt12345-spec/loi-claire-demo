"use client";
import { useEffect, useId, useRef, useState } from "react";

/**
 * Champ de recherche avec résultats instantanés (motif « combobox » ARIA 1.2, liste de liens).
 * Sans JavaScript, c'est un simple champ du formulaire de la bibliothèque : la recherche complète fonctionne toujours.
 * Les autres filtres du formulaire sont repris pour que les propositions respectent le territoire et la langue choisis.
 */
interface Option { title: string; href: string; summary?: string; kind: "hit" | "suggestion" }
export interface InstantSearchText { label: string; placeholder: string; instantTitle: string; instantNone: string; instantHint: string; didYouMean: string }

const FILTERS = ["langue", "pays", "region", "juridiction", "categorie", "sous-categorie"];

export function InstantSearch({ defaultValue, language, t }: { defaultValue: string; language: string; t: InstantSearchText }) {
  const id = useId();
  const listId = `${id}-liste`;
  const [value, setValue] = useState(defaultValue);
  const [options, setOptions] = useState<Option[]>([]);
  const [corrections, setCorrections] = useState<{ from: string; to: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) return;
    const n = ++seq.current;
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({ q, langue: language });
      const form = input.current?.form;
      if (form) for (const k of FILTERS) { const v = new FormData(form).get(k); if (typeof v === "string" && v) params.set(k, v); }
      try {
        const r = await fetch(`/api/recherche?${params}`, { cache: "no-store" });
        if (!r.ok || n !== seq.current) return;
        const body = (await r.json()) as { hits: { title: string; href: string; summary: string }[]; suggestions: { title: string; href: string }[]; corrections: { from: string; to: string }[] };
        const next: Option[] = [...body.hits.map((h) => ({ ...h, kind: "hit" as const })), ...body.suggestions.map((s) => ({ ...s, kind: "suggestion" as const }))];
        setOptions(next);
        setCorrections(body.corrections);
        setActive(-1);
        setOpen(document.activeElement === input.current);
        setStatus(next.length ? t.instantTitle.replace("{n}", String(next.length)) : t.instantNone);
      } catch { /* réseau indisponible : le formulaire classique reste utilisable */ }
    }, 180);
    return () => clearTimeout(timer);
  }, [value, language, t.instantNone, t.instantTitle]);

  // L'option active reste visible dans la liste (défilement minimal, sans animation imposée).
  useEffect(() => {
    if (active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId]);

  const go = (o: Option) => { window.location.assign(o.href); };

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && options.length) { e.preventDefault(); setOpen(true); setActive((a) => (a + 1) % options.length); }
    else if (e.key === "ArrowUp" && options.length) { e.preventDefault(); setOpen(true); setActive((a) => (a <= 0 ? options.length - 1 : a - 1)); }
    else if (e.key === "Escape") { if (open) { e.preventDefault(); setOpen(false); setActive(-1); } }
    else if (e.key === "Enter" && open && active >= 0 && options[active]) { e.preventDefault(); go(options[active]!); }
  }

  const correction = corrections.length ? corrections.reduce((q, c) => q.replace(new RegExp(c.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), c.to), value) : "";

  return (
    <div className="instant">
      <label htmlFor="q">{t.label}</label>
      <input
        ref={input} id="q" name="q" type="search" value={value} placeholder={t.placeholder} maxLength={200} autoComplete="off"
        role="combobox" aria-autocomplete="list" aria-expanded={open && options.length > 0} aria-controls={listId}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined} aria-describedby={`${id}-aide`}
        onChange={(e) => {
          setValue(e.target.value);
          if (e.target.value.trim().length < 2) { setOptions([]); setCorrections([]); setOpen(false); setStatus(""); }
        }}
        onKeyDown={onKey}
        onFocus={() => { if (options.length) setOpen(true); }}
        onBlur={() => { setTimeout(() => setOpen(false), 150); }}
      />
      <p id={`${id}-aide`} className="visually-hidden">{t.instantHint}</p>
      <p className="visually-hidden" role="status" aria-live="polite">{status}</p>
      <ul id={listId} role="listbox" aria-label={t.label} className="instant-list" hidden={!(open && options.length > 0)}>
        {options.map((o, i) => (
          <li key={o.href + o.kind} id={`${listId}-${i}`} role="option" aria-selected={i === active} className={`instant-option${i === active ? " is-active" : ""}${o.kind === "suggestion" ? " is-suggestion" : ""}`}
            onMouseDown={(e) => { e.preventDefault(); go(o); }}>
            <span className="instant-title">{o.title}</span>
            {o.summary ? <span className="instant-summary">{o.summary}</span> : null}
          </li>
        ))}
      </ul>
      {correction && correction.toLowerCase() !== value.toLowerCase() ? (
        <p className="instant-fix">{t.didYouMean}{" "}
          <button type="button" className="text-link" onClick={() => { setValue(correction); input.current?.focus(); }}>{correction}</button>
        </p>
      ) : null}
    </div>
  );
}
