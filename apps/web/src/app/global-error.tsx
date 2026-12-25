"use client";
import "./globals.css";

/** Dernier filet : erreur dans la mise en page racine. Textes dans les trois langues, aucun détail technique. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="fr">
      <body>
        <main className="error-page">
          <h1>Une erreur est survenue</h1>
          <p lang="nl">Er is een fout opgetreden.</p>
          <p lang="en">Something went wrong.</p>
          <p><button type="button" className="btn btn-primary" onClick={reset}>Réessayer · Opnieuw proberen · Try again</button></p>
        </main>
      </body>
    </html>
  );
}
