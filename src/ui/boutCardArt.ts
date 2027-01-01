// =============================================================================
// BOUT CARD ART: bespoke inline SVG emblems for Boss Rush theatrical entrance
// title slams (ui/hud.js showBoutCard). Single-file-safe (zero external images).
// =============================================================================

const EMBLEMS: Record<string, string> = {
  // Mopwater Murray: wet-floor caution triangle + crossed mop handle & bucket splash.
  janitor: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="32,7 58,53 6,53" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linejoin="round" />
      <line x1="32" y1="21" x2="32" y2="36" stroke="currentColor" stroke-width="4" stroke-linecap="round" />
      <circle cx="32" cy="44" r="2.6" fill="currentColor" />
      <path d="M12 58 Q22 54 32 58 T52 58" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity="0.85" />
    </svg>`,

  // Officer Doug Kettle: 6-point Loss Prevention shield badge + crackling taser lightning bolt.
  guard: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 6 L52 14 V31 C52 45 43 53 32 59 C21 53 12 45 12 31 V14 Z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round" />
      <polygon points="35,16 22,34 31,34 27,49 42,29 33,29" fill="currentColor" />
    </svg>`,

  // Dennis Fairweather: corporate clipboard + power necktie.
  manager: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect x="13" y="12" width="38" height="45" rx="3" fill="none" stroke="currentColor" stroke-width="3.2" />
      <rect x="23" y="7" width="18" height="8" rx="2" fill="currentColor" />
      <polygon points="32,21 27,27 29,46 32,51 35,46 37,27" fill="currentColor" />
      <line x1="19" y1="30" x2="24" y2="30" stroke="currentColor" stroke-width="2.4" opacity="0.6" />
      <line x1="40" y1="30" x2="45" y2="30" stroke="currentColor" stroke-width="2.4" opacity="0.6" />
    </svg>`,

  // Skylar Sparkle: glowing ring-light halo + smartphone + live rec dot.
  influencer: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="30" r="21" fill="none" stroke="currentColor" stroke-width="4.2" />
      <circle cx="32" cy="30" r="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="3 3" opacity="0.7" />
      <rect x="25" y="19" width="14" height="22" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.6" />
      <circle cx="32" cy="27" r="3" fill="#ff3b5c" />
      <line x1="32" y1="51" x2="32" y2="60" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" />
      <line x1="22" y1="60" x2="42" y2="60" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" />
    </svg>`,

  // Lorraine Pruitt: shopping trolley + return arrow stamp.
  lastCustomer: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M8 14 H16 L22 40 H49 L55 20 H20" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="25" cy="50" r="4.2" fill="currentColor" />
      <circle cx="46" cy="50" r="4.2" fill="currentColor" />
      <path d="M40 27 H29 L33 23 M29 27 L33 31" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
    </svg>`,

  // THE ANCHOR TENANT: Ophanim concentric rings + 1986 CRT broadcast eye + rabbit ears.
  anchorTenant: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <ellipse cx="32" cy="34" rx="27" ry="11" fill="none" stroke="#3ef2ff" stroke-width="2.2" transform="rotate(-24 32 34)" />
      <ellipse cx="32" cy="34" rx="27" ry="11" fill="none" stroke="currentColor" stroke-width="2.2" transform="rotate(24 32 34)" />
      <line x1="25" y1="18" x2="18" y2="8" stroke="#3ef2ff" stroke-width="2.2" stroke-linecap="round" />
      <line x1="39" y1="18" x2="46" y2="8" stroke="#3ef2ff" stroke-width="2.2" stroke-linecap="round" />
      <rect x="17" y="19" width="30" height="26" rx="4" fill="#140620" stroke="currentColor" stroke-width="3" />
      <circle cx="32" cy="32" r="7.5" fill="none" stroke="currentColor" stroke-width="2.8" />
      <circle cx="32" cy="32" r="3.4" fill="#3ef2ff" />
    </svg>`,

  // Double-Boss Overtime: crossed lightning & double-shift emblem.
  overtime: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="27,7 11,35 23,35 18,57 38,27 26,27" fill="currentColor" />
      <polygon points="46,11 33,35 43,35 39,55 55,28 45,28" fill="currentColor" opacity="0.72" />
    </svg>`,
};

export function boutCardEmblemSvg(theme: string): string {
  return EMBLEMS[theme] ?? EMBLEMS.overtime;
}
