"use client";
import { useEffect, useRef } from "react";

/**
 * Complète un <details> natif (qui fonctionne sans JavaScript) : Échap le ferme et rend le focus à son résumé, un clic
 * à côté le ferme. Ne change rien à son fonctionnement de base ; à placer à l'intérieur du <details>.
 */
export function DetailsDismiss() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const details = marker.current?.closest("details");
    if (!details) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && details.open && !e.defaultPrevented) { e.preventDefault(); details.open = false; details.querySelector("summary")?.focus(); }
    };
    const onDown = (e: PointerEvent) => {
      if (details.open && !details.contains(e.target as Node)) details.open = false;
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, []);
  return <span ref={marker} hidden />;
}
