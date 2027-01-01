import type * as THREE from 'three';
import { closingTime } from '../../config/closingTime.ts';
import type { InteractionItem, InteractionsController } from '../interactions.ts';
import type { Pricing } from '../pricing.ts';
import type { ClosingTimeController } from '../closingTime.ts';

export interface NightSafeFeature {
  kind?: string;
  name?: string;
  zone: string;
  position: THREE.Vector3;
  normal?: THREE.Vector3 | null;
}

export interface NightSafeContext {
  map: { zones: Record<string, { open: boolean }> };
  closing: Pick<ClosingTimeController, 'hasKey' | 'isDone'>;
  interactions: InteractionsController;
  pricing: Pricing;
  state: { over: boolean; showClosingGuidance?: boolean | null };
}

export function buildNightSafe(feature: NightSafeFeature, { map, closing, interactions, pricing, state }: NightSafeContext): void {
  const { name, verb, done, complete, requires } = closingTime.nightSafe;
  const { key } = closingTime.lines.guard;
  const id = 'nightSafe';
  const isDone = (): boolean => closing.isDone('guard');
  const item: InteractionItem = {
    id,
    kind: 'closing',
    label: name,
    verb,
    position: feature.position,
    available: () => map.zones[feature.zone].open && !state.over,
    get cost() { return isDone() ? 0 : pricing.priceOf('closing', id); },
    get priceLabel() { return isDone() ? done : null; },
    get blocked() {
      if (isDone()) return state.showClosingGuidance ? complete : done;
      if (closing.hasKey('guard')) return null;
      return (state.showClosingGuidance ? requires : closingTime.classic.needs) + key;
    },
    use() {}, // The normal purchase event advances the checklist after payment.
  };
  interactions.add(item);
}
