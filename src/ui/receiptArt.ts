// =============================================================================
// RECEIPT ART: what the SHIFT COMPLETE receipt gains over the death receipt (ui/screens.js fills it; styles in
// ui/receiptArt.css; words in config/closingTime.ts receipt.art).
//   receiptArtHtml()           the printed picture: Skylar's van leaving the lot into a striped sunset, drawn in one ink
//                              colour (currentColor) and the paper's colour, as a thermal printer would
//   returnSlipHtml()           the return slip for the Last Customer
//   overtimeCouponHtml(terms)  the coupon stating overtime's terms (config/closingTime.ts overtime), while the choice is open
// =============================================================================

import { closingTime } from '../config/closingTime.ts';
import type { ClosingTimeOvertimeConfig } from '../config/closingTime.ts';
import { bossRush } from '../config/bossRush.ts';

const words = closingTime.receipt.art;
const brArt = bossRush.receipt.art;
const PAPER = 'var(--receipt-paper, #fbf8f1)';

// Left: the mall with its pylon sign; right: the parking deck, a lamp post and the fence. Paper-coloured windows.
const scenery = `
  <rect x="8" y="50" width="84" height="20" />
  <rect x="58" y="26" width="8" height="24" />
  <rect x="46" y="18" width="32" height="12" rx="2" />
  <rect x="49" y="21" width="26" height="6" fill="${PAPER}" />
  ${[16, 30, 44, 72].map((x) => `<rect x="${x}" y="56" width="8" height="5" fill="${PAPER}" />`).join('')}
  <rect x="170" y="55" width="82" height="15" />
  ${[176, 192, 208, 224, 240].map((x) => `<rect x="${x}" y="59" width="7" height="4" fill="${PAPER}" />`).join('')}
  <rect x="234" y="34" width="2" height="21" />
  <rect x="226" y="33" width="12" height="3" />
  ${Array.from({ length: 12 }, (_, i) => `<rect x="${166 + i * 8}" y="64" width="1.4" height="6" fill="${PAPER}" />`).join('')}`;

// The van from behind, driving off down the middle of the road, with a puff of exhaust.
const van = `
  <rect x="116" y="73" width="28" height="17" rx="2" />
  <rect x="119" y="75.5" width="22" height="6" rx="1" fill="${PAPER}" />
  <rect x="117.5" y="84" width="3.5" height="3" fill="${PAPER}" />
  <rect x="139" y="84" width="3.5" height="3" fill="${PAPER}" />
  <rect x="126" y="84.5" width="8" height="2.5" fill="${PAPER}" />
  <rect x="114.5" y="89" width="31" height="2.5" />
  <rect x="117" y="91" width="5" height="4" />
  <rect x="138" y="91" width="5" height="4" />
  <circle cx="111" cy="92" r="2.4" fill="none" stroke="currentColor" stroke-width="1.1" />
  <circle cx="104.5" cy="94.5" r="3.4" fill="none" stroke="currentColor" stroke-width="1.1" />
  <circle cx="97" cy="96" r="2" fill="none" stroke="currentColor" stroke-width="1" />`;

export function receiptArtHtml(): string {
  return `
    <svg class="receipt-art-picture" viewBox="0 0 260 100" role="img" aria-label="${words.caption}" fill="currentColor">
      <defs>
        <pattern id="receipt-art-dots" width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="0.95" />
        </pattern>
      </defs>
      <circle cx="130" cy="70" r="40" fill="url(#receipt-art-dots)" />
      <circle cx="130" cy="70" r="40" fill="none" stroke="currentColor" stroke-width="1.4" />
      ${[[47, 2], [54, 3], [61, 4]].map(([y, h]) => `<rect x="88" y="${y}" width="84" height="${h}" fill="${PAPER}" />`).join('')}
      ${scenery}
      <rect x="0" y="70" width="260" height="30" fill="${PAPER}" />
      <rect x="0" y="69.3" width="260" height="1.5" />
      <path d="M126 70 L58 100 M134 70 L202 100" stroke="currentColor" stroke-width="1.3" fill="none" />
      <path d="M130 71 L130 100" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 3" fill="none" />
      ${van}
    </svg>
    <div class="receipt-art-caption">${words.caption}</div>`;
}

export function returnSlipHtml(): string {
  return `
    <div class="receipt-return-head">${words.returnHead}</div>
    <div class="receipt-line"><span>${words.returnItem}</span><i></i><span>${words.returnValue}</span></div>
    <div class="receipt-return-note">${words.returnNote}</div>`;
}

// Boss Rush true clear thermal print: Grand Atrium skylight dome + breaking 1986 sunrise + shattered Channel 86 rings over the fountain.
export function bossRushReceiptArtHtml(): string {
  return `
    <svg class="receipt-art-picture" viewBox="0 0 260 100" role="img" aria-label="${brArt.caption}" fill="currentColor">
      <defs>
        <pattern id="receipt-br-dots" width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="0.9" />
        </pattern>
      </defs>
      <path d="M24 72 A106 64 0 0 1 236 72" fill="none" stroke="currentColor" stroke-width="1.6" />
      <path d="M44 72 A86 50 0 0 1 216 72" fill="none" stroke="currentColor" stroke-width="1.0" stroke-dasharray="3 3" />
      ${[52, 86, 130, 174, 208].map((x) => `<line x1="${x}" y1="72" x2="130" y2="10" stroke="currentColor" stroke-width="0.7" opacity="0.45" />`).join('')}
      <circle cx="130" cy="64" r="32" fill="url(#receipt-br-dots)" />
      <circle cx="130" cy="64" r="32" fill="none" stroke="currentColor" stroke-width="1.4" />
      ${[[44, 2], [51, 3], [58, 3.5]].map(([y, h]) => `<rect x="94" y="${y}" width="72" height="${h}" fill="${PAPER}" />`).join('')}
      <ellipse cx="130" cy="40" rx="22" ry="7" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="6 4" transform="rotate(-14 130 40)" />
      <ellipse cx="130" cy="40" rx="16" ry="5.5" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="5 5" transform="rotate(18 130 40)" />
      <rect x="120" y="33" width="20" height="14" rx="2" fill="${PAPER}" stroke="currentColor" stroke-width="1.3" />
      <line x1="123" y1="36" x2="137" y2="44" stroke="currentColor" stroke-width="1.2" />
      <line x1="137" y1="36" x2="123" y2="44" stroke="currentColor" stroke-width="1.2" />
      <rect x="0" y="72" width="260" height="28" fill="${PAPER}" />
      <rect x="0" y="71.2" width="260" height="1.6" />
      <rect x="104" y="74" width="52" height="10" rx="1.5" />
      <rect x="108" y="76" width="44" height="3.5" fill="${PAPER}" />
      <rect x="123" y="66" width="14" height="8" />
      <rect x="115" y="63" width="30" height="3.5" />
      <text x="130" y="95" text-anchor="middle" font-size="8" font-weight="700" letter-spacing="2">CH. 86 · SIGNAL TERMINATED</text>
    </svg>
    <div class="receipt-art-caption">${brArt.caption}</div>`;
}

export function bossRushSlipHtml(): string {
  return `
    <div class="receipt-return-head">${brArt.slipHead}</div>
    <div class="receipt-line"><span>${brArt.slipItem}</span><i></i><span>${brArt.slipValue}</span></div>
    <div class="receipt-return-note">${brArt.slipNote}</div>`;
}

export function overtimeCouponHtml(
  terms: ClosingTimeOvertimeConfig = closingTime.overtime,
  extraLines: readonly string[] = [],
): string {
  return `
    <div class="receipt-coupon-head">${words.couponHead}</div>
    ${[...extraLines, ...words.couponLines(terms)].map((line) => `<div class="receipt-coupon-line">${line}</div>`).join('')}
    <div class="receipt-coupon-fine">${words.couponFine}</div>`;
}
