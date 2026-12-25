import type { ReactNode } from "react";

/** Pages de compte, de connexion et d'administration : colonne de travail sobre (jamais indexées). */
export default function EspaceLayout({ children }: { children: ReactNode }) {
  return <div className="shell">{children}</div>;
}
