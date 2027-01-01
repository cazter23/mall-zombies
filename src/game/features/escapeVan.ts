import type * as THREE from 'three';
import { closingTime } from '../../config/closingTime.ts';
import type { EventBus } from '../events.ts';
import type { InteractionItem, InteractionsController } from '../interactions.ts';
import type { Pricing } from '../pricing.ts';
import type { ClosingTimeController } from '../closingTime.ts';

export interface EscapeVanFeature {
  kind?: string;
  name: string;
  zone: string;
  position: THREE.Vector3;
  normal?: THREE.Vector3 | null;
  validation: { position: THREE.Vector3 };
}

export interface EscapeVanContext {
  map: { zones: Record<string, { open: boolean }> };
  closing: ClosingTimeController;
  interactions: InteractionsController;
  pricing: Pricing;
  events: EventBus;
  state: { over: boolean; won: boolean; closingQuest?: boolean; showClosingGuidance?: boolean | null };
}

export interface EscapeVanClosingState {
  readonly missingKeys: readonly string[];
  readonly missingDuties: readonly { readonly bossId: string; readonly duty: string; readonly place: string }[];
  hasKey(bossId: string): boolean;
  readonly validated: boolean;
  readonly lastCustomerDefeated: boolean;
}

// Every missing key first, then the unfinished duties whose key is already held.
function prerequisites(closing: Pick<EscapeVanClosingState, 'missingKeys' | 'missingDuties' | 'hasKey'>): string[] {
  const duties = closing.missingDuties.filter(({ bossId }) => closing.hasKey(bossId)).map(({ duty }) => duty);
  return [...closing.missingKeys, ...duties];
}

export function vanNeeds(closing: EscapeVanClosingState): string[] {
  return [...prerequisites(closing), ...(closing.validated ? [] : [closingTime.validation.missing]),
    ...(closing.lastCustomerDefeated ? [] : [closingTime.finale.missing])];
}

// Classic names one missing thing at a time, using the duty's place rather than the checklist line.
function prerequisiteClassic(closing: Pick<EscapeVanClosingState, 'missingKeys' | 'missingDuties'>): string | null {
  const { needs, unfinished } = closingTime.classic;
  const [key] = closing.missingKeys;
  if (key) return needs + key;
  const [duty] = closing.missingDuties;
  return duty ? unfinished + duty.place : null;
}

export function vanNeedsClassic(closing: EscapeVanClosingState): string | null {
  return prerequisiteClassic(closing) ?? (closing.validated ? null : closingTime.classic.needs + closingTime.validation.missing)
    ?? (closing.lastCustomerDefeated ? null : closingTime.classic.needs + closingTime.finale.missing);
}

export function buildEscapeVan(feature: EscapeVanFeature, { map, closing, interactions, pricing, events, state }: EscapeVanContext): void {
  const { name, verb, blockedPrefix, priceLabel } = closingTime.van;
  // (Not in an arena run: Lot Full has no Closing Time, so no van to start and nothing to validate.)
  const available = (): boolean => map.zones[feature.zone].open && !state.over && !state.won && state.closingQuest !== false;
  const machine = closingTime.validation;
  const validationItem: InteractionItem = {
    id: 'validation',
    kind: 'closing',
    label: machine.name,
    verb: machine.verb,
    position: feature.validation.position,
    available,
    get cost() { return closing.validated ? 0 : pricing.priceOf('closing', 'validation'); },
    get priceLabel() { return closing.validated ? machine.done : null; },
    get blocked() {
      if (closing.validated) return closing.lastCustomerDefeated ? machine.cleared : machine.complete;
      if (closing.readyToValidate) return null;
      return state.showClosingGuidance ? blockedPrefix + prerequisites(closing).join(', ') : prerequisiteClassic(closing);
    },
    use() {}, // The paid purchase event validates once in g.closing and announces closingValidated.
  };
  interactions.add(validationItem);
  const vanItem: InteractionItem = {
    id: feature.name,
    label: name,
    verb,
    cost: 0,
    priceLabel,
    quiet: true,
    position: feature.position,
    available,
    get blocked() {
      if (closing.readyToLeave) return null;
      return state.showClosingGuidance ? blockedPrefix + vanNeeds(closing).join(', ') : vanNeedsClassic(closing);
    },
    use: () => events.emit('escapeVanStart'),
  };
  interactions.add(vanItem);
}
