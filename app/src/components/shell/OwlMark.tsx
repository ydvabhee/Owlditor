/** Owlditor mascot (original drawing, DESIGN §7). `blink` animates the eyes while test clocks advance. */
export function OwlMark({ size = 30, blink = false, title }: { size?: number; blink?: boolean; title?: string }) {
  return (
    <svg className={`owl${blink ? " blink" : ""}`} width={size} height={size} viewBox="0 0 64 64" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M14 14 L20 24 L26 18 Z M50 14 L44 24 L38 18 Z" fill="#1B2A4A" />
      <ellipse cx="32" cy="38" rx="20" ry="22" fill="#E8A33D" stroke="#1B2A4A" strokeWidth="2.5" />
      <circle cx="23" cy="33" r="8" fill="#fff" stroke="#1B2A4A" strokeWidth="2.5" />
      <circle cx="41" cy="33" r="8" fill="#fff" stroke="#1B2A4A" strokeWidth="2.5" />
      <path d="M31 33 h2" stroke="#1B2A4A" strokeWidth="2.5" />
      <circle className="eye" cx="23" cy="33" r="3" fill="#1B2A4A" />
      <circle className="eye" cx="41" cy="33" r="3" fill="#1B2A4A" />
      <path d="M29 42 L32 47 L35 42 Z" fill="#1B2A4A" />
    </svg>
  );
}
