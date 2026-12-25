import type { ReactNode } from "react";

/** En-tête de page éditorial : surtitre, titre, chapeau. Un seul h1 par page. */
export function PageIntro({ eyebrow, title, lead, children }: { eyebrow?: ReactNode; title: string; lead?: string; children?: ReactNode }) {
  return (
    <header className="page-intro">
      <div className="container">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {lead ? <p className="lead">{lead}</p> : null}
        {children}
      </div>
    </header>
  );
}

/** Section de page : titre h2 relié par aria-labelledby, fond optionnel (papier, sable, encre). */
export function Section({ id, title, tone = "paper", lead, children, narrow }: {
  id: string; title: string; tone?: "paper" | "white" | "sand" | "ink"; lead?: string; children: ReactNode; narrow?: boolean;
}) {
  return (
    <section className={`section tone-${tone}`} aria-labelledby={`${id}-titre`}>
      <div className={narrow ? "container reading" : "container"}>
        <h2 id={`${id}-titre`} className="section-title">{title}</h2>
        {lead ? <p className="section-lead">{lead}</p> : null}
        {children}
      </div>
    </section>
  );
}

/** Étiquette d'état honnête (« En préparation », « Disponible »). */
export function StatusTag({ kind, children }: { kind: "preparing" | "available" | "provisional"; children: ReactNode }) {
  return <span className={`status-tag status-${kind}`}>{children}</span>;
}

/** Corps de texte long (pages légales, à propos) en colonne de lecture. */
export function Prose({ children }: { children: ReactNode }) {
  return <div className="container reading prose">{children}</div>;
}
