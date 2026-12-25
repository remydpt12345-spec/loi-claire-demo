"use client";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

/**
 * Menu mobile : bouton (aria-expanded) + panneau. Sur grand écran, le panneau est toujours visible (CSS).
 * Échap (où que soit le focus) ferme le menu et rend le focus au bouton ; un clic à côté ou sur un lien le ferme aussi.
 * À l'ouverture, les lignes apparaissent en cascade (CSS, < 300 ms, aucune sans « réduire les animations »).
 * Sans JavaScript, toutes les rubriques restent accessibles depuis le pied de page.
 */
export function MobileMenu({ openLabel, closeLabel, children }: { openLabel: string; closeLabel: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // Un élément intérieur (sélecteur de territoire ouvert) qui a déjà traité Échap se ferme seul, sans fermer le menu.
      if (e.key === "Escape" && !e.defaultPrevented) { setOpen(false); button.current?.focus(); }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, [open]);
  const onClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("a")) setOpen(false);
  };
  return (
    <>
      <button ref={button} id="menu-bouton" type="button" className="menu-toggle" aria-expanded={open} aria-controls="menu-principal" onClick={() => setOpen((o) => !o)}>
        <span className="menu-icon" aria-hidden="true"><span /><span /><span /></span>
        <span>{open ? closeLabel : openLabel}</span>
      </button>
      <div ref={panel} id="menu-principal" className={open ? "menu-panel is-open" : "menu-panel"} onClick={onClick}>
        {children}
      </div>
    </>
  );
}
