// The same twelve rays, button eye and pink cheeks as world/sunnyModel.js.
// Accessories share the same registration point so the sticker stays legible at small sizes.
const props: Record<string, string> = {
  wave: `<path d="M85 65Q104 70 105 42" fill="none" stroke-width="7"/>
    <g class="sunny-wave" fill="#fff6d8"><path d="M99 47Q88 33 94 32L99 35L96 23Q98 18 102 23L105 30L106 19Q110 15 112 21L112 32L117 26Q124 24 121 34L115 46Z"/>
    <path d="M98 44L115 43L115 51L99 52Z"/></g>`,
  break: `<g transform="rotate(10 90 80)"><path d="M78 60H106L102 98H82Z" fill="#fff6d8"/>
    <path d="M79 71H105L103 87H81Z" fill="#ff6795"/><path d="M93 57V43L76 40" fill="none" stroke="#247a91" stroke-width="5"/>
    <rect x="75" y="54" width="34" height="7" rx="3" fill="#a4f3da"/>
    <path d="M107 75Q92 71 96 82Q98 90 109 86Z" fill="#fff6d8"/></g>`,
  headset: `<path d="M16 58C3 -10 109 -10 95 58" fill="none" stroke-width="8"/>
    <g fill="#ff6896"><rect x="8" y="41" width="17" height="31" rx="7"/><rect x="86" y="41" width="17" height="31" rx="7"/></g>
    <path d="M96 69Q96 86 69 78" fill="none" stroke-width="5"/><rect x="61" y="73" width="14" height="9" rx="4" fill="#77e6d5"/>`,
  file: `<g transform="rotate(14 92 74)"><rect x="74" y="53" width="39" height="48" rx="4" fill="#e99552"/>
    <path d="M79 58H108V95H79Z" fill="#fff6d8"/><path d="M86 50H101V61H86Z" fill="#8ad4ca"/>
    <path d="M84 70H101M84 77H97M84 84H95"/><circle cx="76" cy="82" r="7" fill="#fff6d8"/></g>`,
  goggles: `<path d="M12 46H99" stroke-width="10"/><path d="M24 36H87V51Q83 68 64 57L55 49L47 57Q26 67 24 49Z" fill="#57dfe7" fill-opacity=".42"/>
    <path d="M29 47L36 40M70 49L79 40" stroke="#fff" stroke-width="4"/>`,
  heart: `<g transform="rotate(-12 94 76)"><path fill="#fff" d="M72 61H116V95H72Z"/>
    <path fill="#dd4065" d="M94 87Q72 69 87 68Q92 68 94 73Q99 62 106 71Q111 77 94 87Z"/></g>`,
};

export function sunny(pose: string): string {
  return `<svg class="sunny sunny-${pose}" aria-hidden="true" viewBox="0 0 126 114" stroke="#341c37" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    <path fill="#ffaf1c" d="${Array.from({ length: 24 }, (_, i) => {
      const a = Math.PI * i / 12, r = i % 2 ? 37 : 53;
      return (i ? 'L' : 'M') + Math.round(55 + r * Math.cos(a)) + ' ' + Math.round(54 + r * Math.sin(a));
    }).join('')}Z"/>
    <circle cx="55" cy="54" r="38" fill="#ffd23f"/>
    <g stroke="none" fill="#ff8fa8"><ellipse cx="31" cy="61" rx="8" ry="5"/><ellipse cx="78" cy="61" rx="8" ry="5"/></g>
    <circle cx="40" cy="46" r="11" fill="#fff"/><circle cx="43" cy="46" r="4" fill="#341c37"/>
    <circle cx="69" cy="45" r="10" fill="#3a86ff"/><path d="M66 42L72 48M72 42L66 48" stroke="#fff"/>
    <path d="M35 64Q55 74 76 60Q58 96 35 64Z" fill="#722645"/>
    <path d="M49 75Q57 69 64 74Q57 80 49 75" fill="#ff93a9" stroke="none"/>
    ${props[pose]}
  </svg>`;
}

const signs: readonly string[] = [
  'Some restrictions apply. Including death.',
  'Two weeks of paid time off-site.',
  'No experience or pulse required.',
  'Ask about our revolving-door policy.',
  'Night shift openings. Constantly.',
];

export function hiringLine(): string {
  return signs[Math.floor(Math.random() * signs.length)];
}

export interface SunnyRun {
  shiftComplete?: boolean;
  won?: boolean;
  round: number;
  kills?: number;
  pointsRemaining?: number;
  meleeKills?: number;
  secondChanceUsed?: boolean;
  timeAlive?: number;
}

export function returnLine(run: SunnyRun): string {
  if (run.shiftComplete || run.won) return 'Congratulations! Your next shift starts immediately.';
  if (run.round <= 1) return 'Orientation will be repeated.';
  if ((run.kills ?? 0) >= 500) return 'Exceptional customer service.';
  if ((run.pointsRemaining ?? 0) >= 5000) return 'Your benefits have been redistributed.';
  if ((run.meleeKills ?? 0) >= 10) return 'Please return the box cutter to Receiving.';
  return run.round >= 10 ? 'Management appreciates the unpaid overtime.' : 'Welcome back! We filled your position.';
}

const signsByMode: Record<string, [color: string, line: string, icon: string]> = {
  directed: ['#9ee8d3', 'Management will be watching.', `
    <rect x="21" y="16" width="58" height="72" rx="6" fill="#fffbdb"/>
    <path d="M36 24V12H64V24Z" fill="#ff839d"/>
    <path d="M31 41L36 46L44 35M31 65L36 70L44 59M53 42H68M53 65H68" fill="none"/>`],
  classic: ['#ffb06d', "You're on your own, associate.", `
    <path d="M9 28L36 19L63 28L91 19V75L63 84L36 75L9 84Z" fill="#fffbdb"/>
    <path d="M36 19L63 28V84L36 75Z" fill="#f8c77a"/>
    <path d="M19 63L50 44L60 59L80 43" fill="none" stroke-dasharray="4 7"/>
    <path d="M73 36L85 48M85 36L73 48" stroke="#cf275d"/>`],
  extraModes: ['#ff8ca8', 'All exits are temporarily permanent.', `
    <rect x="9" y="23" width="82" height="55" rx="5" fill="#fffbdb"/>
    <path d="M21 65V35H43V65M51 51H80M69 40L80 51L69 62" fill="none"/>
    <path d="M17 59L46 42" stroke="#cf275d" stroke-width="8"/>`],
};

export function modeSigns(): string {
  return Object.entries(signsByMode).map(([mode, [color, line, icon]]) =>
    `<div class="mode-sign sign-${mode}" style="background:${color}" aria-hidden="true">
      <svg viewBox="0 0 100 100" stroke="#341c37" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>
      ${line}
    </div>`).join('');
}

// A fictional line item. Never included in points, tickets or saved stats.
export function courtesyLine(run: SunnyRun): [string, string] {
  if (run.round <= 1) return ['Training period', 'EXTENDED'];
  if (run.secondChanceUsed) return ['Returns remaining', '0'];
  if ((run.meleeKills ?? 0) >= 10) return ['Blade replacements', 'DENIED'];
  if ((run.kills ?? 0) >= 100) return ['Customer complaints', String(run.kills ?? 0)];
  if ((run.timeAlive ?? 0) >= 600) return ['Overtime pay', '$0.00'];
  return ['Severance package', '1 PRETZEL'];
}
