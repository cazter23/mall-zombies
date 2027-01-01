// =============================================================================
// THE BUILD-A-BLASTER ORDER FORM (owned by game/features/workshopRitual.js).
// Hold interact at the bench and this opens: every Stuffing in one column, every Heart in the other, already filled in
// (your last order, else today's first stuffing and its usual Heart), so pressing confirm again orders straight away.
// The world does NOT stop: while it is open the player stands still (createGame skips movement, the gun and buying
// while state.menu is set) and the zombies keep coming. Cancel, death or Play again close it.
//
// DOM-free. ui/orderForm.js draws `view`; input arrives as ACTIONS (config/controls.ts menuUp/menuDown/menuLeft/menuRight/
// menuConfirm/menuBack) plus the left stick, read through core/menuNav.js (the one menu model: a held direction repeats),
// so keyboard, mouse wheel and controller all work.
//
//   const form = createOrderForm({ input, state, wallet, events, sound, price, options, defaults, onOrder, label, player, position })
//     price()      what this order costs now (g.pricing)
//     options()    { stuffings: [{ id, available, note }], hearts: [{ id, available, note }] } in display order
//     defaults()   { stuffing, heart } to fill the form with
//     onOrder(stuffing, heart)  the order went through (points already spent)
//   form.open() / form.close() / form.update(dt) / form.isOpen / form.view
// =============================================================================

import { workshopHearts, stuffingById, stuffingBlurb, orderForm as cfg } from '../../config/workshop.ts';
import { gunStyle } from '../../config/gunStyle.js';
import { createMenuNav, GAME_MENU_ACTIONS } from '../../core/menuNav.ts';
import type { InputController } from '../../core/input.ts';
import type { EventBus } from '../events.ts';
import type { Wallet } from '../wallet.ts';

export interface OrderFormHeartInput {
  id: string;
  available?: boolean;
  note?: string | null;
}

interface NormalizedHeartOption {
  id: string;
  available?: boolean;
  note?: string | null;
}

export interface OrderFormOption {
  id: string;
  available: boolean;
  note: string | null;
}

export interface OrderFormOptions {
  stuffings: readonly OrderFormOption[];
  hearts: readonly (string | OrderFormHeartInput)[];
}

export interface OrderFormStuffingView {
  id: string;
  name: string;
  blurb: string;
  color: number;
  available: boolean;
  note: string | null;
  selected: boolean;
}

export interface OrderFormHeartView {
  id: string;
  name: string;
  blurb: string;
  color: number;
  available: boolean;
  note: string | null;
  selected: boolean;
}

export interface OrderFormView {
  title: string;
  buildBlurb: string;
  column: number;
  cost: number;
  canAfford: boolean;
  shortfall: number;
  denied: boolean;
  stuffings: OrderFormStuffingView[];
  hearts: OrderFormHeartView[];
}

interface OrderFormSound {
  play(name: string): unknown;
}

export interface OrderFormOptionsBag {
  input: InputController;
  state: { menu: string | null };
  wallet: Pick<Wallet, 'spend' | 'canAfford' | 'points'>;
  events: EventBus;
  sound?: OrderFormSound | null;
  price: () => number;
  options: () => OrderFormOptions;
  defaults: () => { stuffing: string | null; heart: string | null };
  onOrder: (stuffing: string, heart: string) => void;
  label: () => string;
  player?: { position: { x: number; z: number } } | null;
  position?: { x: number; z: number } | null;
}

export interface OrderFormController {
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  update(dt: number): void;
  readonly view: OrderFormView | null;
  reset(): void;
}

const heartColors: Record<string, number> = gunStyle.heart.colors;
const normalizeHearts = (hearts: readonly (string | OrderFormHeartInput)[]): NormalizedHeartOption[] => hearts.map((h) => (typeof h === 'string' ? { id: h, available: true, note: null } : h));

export function createOrderForm({ input, state, wallet, events, sound, price, options, defaults, onOrder, label, player = null, position = null }: OrderFormOptionsBag): OrderFormController {
  let open = false;
  let column = 0; // 0 = Stuffing, 1 = Heart
  let stuffing: string | null = null;
  let heart: string | null = null;
  let denied = 0;
  const nav = createMenuNav({ actions: GAME_MENU_ACTIONS }); // (D-pad, keys, wheel and left stick; held, they repeat)

  function setOpen(value: boolean): void {
    open = value;
    state.menu = value ? 'orderForm' : null;
  }

  events?.on('playerHit', () => { if (open) setOpen(false); });

  function move(column_: number, step: number): void {
    const { stuffings, hearts } = options();
    if (column_ === 0) {
      const ids = stuffings.filter((s) => s.available).map((s) => s.id);
      if (!ids.length) return;
      const i = stuffing === null ? -1 : ids.indexOf(stuffing);
      stuffing = ids[(Math.max(0, i) + step + ids.length) % ids.length];
    } else {
      const ids = normalizeHearts(hearts).filter((h) => h.available !== false).map((h) => h.id);
      if (!ids.length) return;
      const i = heart === null ? -1 : ids.indexOf(heart);
      heart = ids[(Math.max(0, i) + step + ids.length) % ids.length];
    }
  }

  function confirm(): void {
    if (!stuffing || !heart) return;
    const cost = price();
    if (!wallet.spend(cost)) {
      denied = cfg.deniedSeconds;
      sound?.play('denied');
      return;
    }
    sound?.play('purchase');
    events.emit('purchase', { label: label(), cost, kind: 'workshop', id: 'orderForm' });
    const order = { stuffing, heart };
    setOpen(false);
    onOrder(order.stuffing, order.heart);
  }

  return {
    get isOpen() { return open; },

    open() {
      const fill = defaults();
      stuffing = fill.stuffing;
      heart = fill.heart;
      column = 0;
      denied = 0;
      nav.prime(input); // (a stick or key already held doesn't count)
      setOpen(true);
    },

    close() {
      if (open) setOpen(false);
    },

    /** Press handling while open. Runs on the fixed tick (features.update). */
    update(dt) {
      if (!open) return;
      denied = Math.max(0, denied - dt);
      if (player && position && Math.hypot(player.position.x - position.x, player.position.z - position.z) > cfg.closeDistance) {
        setOpen(false);
        return;
      }
      const step = nav.read(input, dt);
      if (step.back) {
        setOpen(false);
        return;
      }
      if (step.x) column = step.x > 0 ? 1 : 0;
      if (step.y) move(column, step.y); // (+1 = down the list)
      // The bins re-roll every round, form open or not: a pick that left them moves to one that is in (none: no order).
      const currentOptions = options();
      if (!currentOptions.stuffings.some((s) => s.id === stuffing && s.available)) {
        stuffing = null;
        move(0, 0);
      }
      if (!normalizeHearts(currentOptions.hearts).some((h) => h.id === heart && h.available !== false)) {
        heart = null;
        move(1, 0);
      }
      if (step.confirm && stuffing && heart) confirm();
    },

    /** What ui/orderForm.js draws. Null while closed. */
    get view() {
      if (!open) return null;
      const { stuffings, hearts } = options();
      const cost = price();
      return {
        title: label(),
        buildBlurb: cfg.buildBlurb,
        column,
        cost,
        canAfford: wallet.canAfford(cost),
        shortfall: Math.max(0, cost - wallet.points),
        denied: denied > 0,
        stuffings: stuffings.map((s) => {
          const info = stuffingById(s.id);
          if (!info) throw new Error(`workshop: unknown stuffing "${s.id}"`);
          return {
            id: s.id, name: info.name, blurb: stuffingBlurb(s.id), color: info.color,
            available: s.available, note: s.note, selected: s.id === stuffing,
          };
        }),
        hearts: normalizeHearts(hearts).map((h) => ({
          id: h.id, name: workshopHearts[h.id].name, blurb: workshopHearts[h.id].blurb, color: heartColors[h.id],
          available: h.available !== false, note: h.note ?? null, selected: h.id === heart,
        })), // (color: its badge on the gun)
      };
    },

    reset() {
      setOpen(false);
      denied = 0;
    },
  };
}
