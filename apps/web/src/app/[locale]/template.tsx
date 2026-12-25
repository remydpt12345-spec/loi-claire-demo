import { ViewTransition, type ReactNode } from "react";

/**
 * Changement de page : le contenu sort en fondu (120 ms) et le nouveau entre en fondu avec un léger glissement vers le
 * haut (200 ms). L'en-tête (dans le layout) ne bouge pas. Uniquement sur les navigations internes (<Link>), via l'API
 * View Transitions du navigateur, intégrée à React 19.3 / Next.js 16 : sans prise en charge, la page change
 * normalement. Retour arrière du navigateur : pas d'animation (choix de React, préserve défilement et formulaires).
 * Avec « réduire les animations », aucune animation (voir globals.css).
 */
export default function Template({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page-enter" exit="page-exit" default="none">
      <div className="page-frame">{children}</div>
    </ViewTransition>
  );
}
