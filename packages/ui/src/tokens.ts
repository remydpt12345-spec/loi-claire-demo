/**
 * Design system de Loi Claire — « Clarté éditoriale ».
 * Identité : la rigueur d'un document juridique bien composé (titres à empattement, colonnes respirantes,
 * filets fins) + la simplicité d'un service numérique (actions claires, sans jargon).
 * Bleu nuit pour la confiance, bleu-vert pour l'action, sable et papier pour la chaleur. Aucun dégradé décoratif.
 * Toute paire texte/fond utilisée doit respecter WCAG 2.2 AA (testé).
 */
export const colors = {
  ink: "#101D32",        // bleu nuit : texte principal, pied de page
  navy: "#193653",       // bleu profond : titres, surfaces sombres
  teal: "#167E85",       // bleu-vert : éléments graphiques, bordures actives
  tealDark: "#0F5E63",   // bleu-vert foncé : liens et boutons (contraste AA sur tous les fonds clairs)
  tealLight: "#7EDBD0",  // accent sur fond sombre
  tealSoft: "#E4F1EF",   // fond teinté (bandeaux d'information, éléments actifs)
  paper: "#F7F7F4",      // fond principal
  sand: "#EEEAE1",       // fond secondaire chaud (sections alternées)
  white: "#FFFFFF",
  slate: "#4F5C70",      // texte secondaire
  line: "#D9DEE5",       // filets et bordures décoratives
  lineStrong: "#7A8698", // bordures de champs (contraste non textuel ≥ 3:1)
  danger: "#B42318",
  warning: "#7A4F00",
  warningSoft: "#FFF4DC",
  success: "#1E6B3A",
} as const;

/** Paires texte / fond réellement utilisées, avec le contraste minimal exigé (4,5 texte normal, 3 éléments graphiques). */
export const contrastPairs: { name: string; fg: keyof typeof colors; bg: keyof typeof colors; min: number }[] = [
  { name: "texte principal", fg: "ink", bg: "paper", min: 4.5 },
  { name: "texte principal sur blanc", fg: "ink", bg: "white", min: 4.5 },
  { name: "texte principal sur sable", fg: "ink", bg: "sand", min: 4.5 },
  { name: "titres", fg: "navy", bg: "paper", min: 4.5 },
  { name: "titres sur sable", fg: "navy", bg: "sand", min: 4.5 },
  { name: "texte secondaire", fg: "slate", bg: "paper", min: 4.5 },
  { name: "texte secondaire sur blanc", fg: "slate", bg: "white", min: 4.5 },
  { name: "texte secondaire sur sable", fg: "slate", bg: "sand", min: 4.5 },
  { name: "lien", fg: "tealDark", bg: "paper", min: 4.5 },
  { name: "lien sur blanc", fg: "tealDark", bg: "white", min: 4.5 },
  { name: "lien sur sable", fg: "tealDark", bg: "sand", min: 4.5 },
  { name: "lien sur fond teinté", fg: "tealDark", bg: "tealSoft", min: 4.5 },
  { name: "texte sur fond teinté", fg: "ink", bg: "tealSoft", min: 4.5 },
  { name: "bouton principal", fg: "white", bg: "tealDark", min: 4.5 },
  { name: "bouton sur fond sombre", fg: "ink", bg: "tealLight", min: 4.5 },
  { name: "texte sur fond sombre", fg: "white", bg: "ink", min: 4.5 },
  { name: "texte sur bleu profond", fg: "white", bg: "navy", min: 4.5 },
  { name: "accent sur fond sombre", fg: "tealLight", bg: "navy", min: 4.5 },
  { name: "accent sur bleu nuit", fg: "tealLight", bg: "ink", min: 4.5 },
  { name: "bordure de champ", fg: "lineStrong", bg: "white", min: 3 },
  { name: "élément graphique bleu-vert", fg: "teal", bg: "paper", min: 3 },
  { name: "erreur", fg: "danger", bg: "white", min: 4.5 },
  { name: "avertissement", fg: "warning", bg: "warningSoft", min: 4.5 },
  { name: "succès", fg: "success", bg: "white", min: 4.5 },
];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rapport de contraste WCAG entre deux couleurs hexadécimales. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export const space = { 1: "0.25rem", 2: "0.5rem", 3: "0.75rem", 4: "1rem", 6: "1.5rem", 8: "2rem", 12: "3rem", 16: "4rem", 24: "6rem" } as const;
export const radius = { sm: "6px", md: "10px", lg: "16px", pill: "999px" } as const;
/**
 * Polices système uniquement : aucun téléchargement (performance, vie privée, pas de dépendance à un tiers).
 * Titres : serif éditoriale (Charter / Iowan / Palatino / Georgia selon l'appareil) ; texte : sans-serif système.
 */
export const font = {
  display: "Charter, 'Bitstream Charter', 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif",
  family: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  size: { sm: "0.875rem", base: "1rem", lg: "1.125rem", xl: "1.375rem", "2xl": "1.75rem", "3xl": "2.25rem", "4xl": "3rem" },
} as const;
/**
 * Mouvement « Clarté éditoriale » : précis et calme, sans rebond. Gestes courants < 300 ms, transformations < 500 ms.
 * `hold` : durée d'appui d'une confirmation irréversible (l'action n'est jamais retardée après la confirmation).
 * Avec « réduire les animations », toutes les durées tombent à 0 (état final immédiat) — `hold` reste, c'est une sécurité.
 */
export const motion = { fast: "120ms", base: "200ms", slow: "320ms", stagger: "35ms", hold: "1000ms", easing: "cubic-bezier(0.2, 0, 0, 1)" } as const;
export const layout = { container: "76rem", reading: "42rem", breakpoints: { tablet: "48rem", desktop: "64rem" } } as const;
