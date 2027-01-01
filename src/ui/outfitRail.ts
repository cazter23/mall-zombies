// =============================================================================
// OUTFIT RAIL (the drawing half; game/outfitRail.js decides what pulses): a little chrome hanger rail with four price tags, one per
// slot (head, torso, feet, accessory). A worn item's tag is in the item's signature colour with its icon and short name; an EMPTY slot
// is a dashed silhouette with the slot's name, so the rail says from round 1 that there is more to buy.
//
//   const rail = createOutfitRail({ variant })   variant: 'hud' (the corner of the screen), 'pause' (large, with each item's stat
//                                                lines), 'receipt' (the death receipt's DIED WEARING row)
//   rail.el                                      the element to put somewhere
//   rail.setSlot(slot, id, lines = [])           dress one slot (id null = empty); lines = [{ text, good }] (pause only)
//   rail.set([{ slot, id, lines }])              dress several
//   rail.clear()                                 every slot empty
//   rail.pulse(slot)                             swing and flash that tag (restarts if it is already swinging)
// Colours come from config/wardrobe.ts (`color`), the swing and flash from retail.css (.outfit-tag.pulse).
// =============================================================================
import { wardrobeItems, wardrobeSlots, outfitRail as cfg } from '../config/wardrobe.ts';
import { iconSvg, slotSvg } from './outfitIcons.ts';

export type OutfitRailVariant = 'hud' | 'pause' | 'receipt';

export interface OutfitRailLine {
  text: string;
  good: boolean;
}

export interface OutfitRailEntry {
  slot: string;
  id: string | null;
  lines?: readonly OutfitRailLine[];
}

interface OutfitTag extends HTMLDivElement {
  _pulseTimer?: ReturnType<typeof setTimeout>;
}

export interface OutfitRail {
  el: HTMLDivElement;
  setSlot(slot: string, id: string | null, lines?: readonly OutfitRailLine[]): void;
  set(entries: readonly OutfitRailEntry[]): void;
  clear(): void;
  pulse(slot: string): void;
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
// Dark ink on a light tag, light ink on a dark one (relative luminance of the item's colour).
const inkFor = (n: number): string => {
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#1c1220' : '#fff8ec';
};

export function createOutfitRail({ variant = 'hud' }: { variant?: OutfitRailVariant } = {}): OutfitRail {
  const el = document.createElement('div');
  el.className = `outfit-rail outfit-${variant}`;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', variant === 'receipt' ? 'Outfit worn at death' : 'Equipped wardrobe');
  if (variant !== 'receipt') {
    const bar = document.createElement('div');
    bar.className = 'outfit-bar';
    el.append(bar);
  }
  const tags: Record<string, OutfitTag> = {};
  const slotLabels: Record<string, string> = {};
  for (const [slot, label] of Object.entries(wardrobeSlots)) {
    const tag: OutfitTag = document.createElement('div');
    tag.className = 'outfit-tag empty';
    tag.dataset.slot = slot;
    tag.title = `${label}: Empty`;
    el.append(tag);
    tags[slot] = tag;
    slotLabels[slot] = label;
  }

  function setSlot(slot: string, id: string | null, lines: readonly OutfitRailLine[] = []): void {
    const tag = tags[slot];
    const item = id ? wardrobeItems[id] : null;
    tag.classList.toggle('empty', !item);
    tag.title = `${slotLabels[slot]}: ${item?.name ?? 'Empty'}`;
    if (item) {
      tag.style.setProperty('--tag', hex(item.color));
      tag.style.setProperty('--ink', inkFor(item.color));
    } else {
      tag.style.removeProperty('--tag');
      tag.style.removeProperty('--ink');
    }
    const lineHtml = variant === 'pause' && lines.length
      ? `<ul class="tag-lines">${lines.map(({ text, good }) => `<li class="${good ? 'good' : 'bad'}">${text}</li>`).join('')}</ul>` : '';
    tag.innerHTML = `<i class="tag-hook"></i><div class="tag-body">${item ? iconSvg(item.icon) : slotSvg(slot)}`
      + `<span class="tag-name">${item ? item.shortName : cfg.emptyLabels[slot]}</span></div>${lineHtml}`;
  }
  const clear = (): void => { for (const slot of Object.keys(tags)) setSlot(slot, null); };
  clear();

  return {
    el,
    setSlot,
    set(entries) { for (const { slot, id, lines } of entries) setSlot(slot, id, lines); },
    clear,
    pulse(slot) {
      const tag = tags[slot];
      if (!tag || tag.classList.contains('empty')) return;
      if (tag.classList.contains('pulse')) {
        if (typeof tag.getAnimations === 'function') {
          for (const a of tag.getAnimations({ subtree: true })) {
            a.currentTime = 0;
            a.play();
          }
        }
      } else {
        tag.classList.add('pulse');
      }
      if (tag._pulseTimer !== undefined) clearTimeout(tag._pulseTimer);
      tag._pulseTimer = setTimeout(() => tag.classList.remove('pulse'), cfg.pulseSeconds * 1000);
    },
  };
}
