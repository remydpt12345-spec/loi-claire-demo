/** Marque Loi Claire : un « L » net sur fond encre, et un point sarcelle — la clarté. Purement décorative (aria-hidden). */
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <rect width="40" height="40" rx="10" fill="var(--lc-ink)" />
      <path d="M13 9h5v17h11v5H13z" fill="var(--lc-white)" />
      <circle cx="28" cy="13" r="3.5" fill="var(--lc-teal-light)" />
    </svg>
  );
}
