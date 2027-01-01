// Lost and Found: which pieces of lost property (config/lostFound.ts) have been logged, for good.
// The record lives with the Survival Guide's (game/guideSave.ts `found`): one binder, one localStorage key.
// A pickup is written at once (it is rare, and it must survive a closed tab). An assisted run logs nothing, and nothing
// is logged once the player is dead. Unlike a kill count there is nothing to replay: a found item stays found.
// 'lostFound' { itemId, found, total, complete, pa } announces each pickup.
//
// READERS (the guide's Lost and Found section, a challenges tab): `progress()` is the whole answer:
//   { found, total, complete, items: [{ id, name, area, found }] }
import { lostFound, lostItem } from '../config/lostFound.ts';
import type { EventBus } from './events.ts';
import type { GuideSaveController } from './guideSave.ts';

/** One lost-property item and whether it has been logged. */
export interface LostFoundProgressItem {
  id: string;
  name: string;
  area: string;
  found: boolean;
}

/** Lost and Found progress, straight from a record. */
export interface LostFoundProgress {
  found: number;
  total: number;
  complete: boolean;
  items: LostFoundProgressItem[];
}

/** Options supplied to createLostFound. */
export interface LostFoundOptions {
  events: EventBus;
  state: { assisted: boolean; over: boolean };
  save: Pick<GuideSaveController, 'found' | 'find' | 'lose' | 'flush'>;
}

/** The Lost and Found controller returned by createLostFound. */
export interface LostFoundController {
  found(id: string): boolean;
  progress(): LostFoundProgress;
  /** Why this run cannot log anything, as words for the prompt, or null. */
  readonly blocked: string | null;
  /** Log an item. False when it is unknown, already logged, or this run does not count. */
  pickUp(id: string): boolean;
  /** Developer shortcut: g.lostFound.debug('badge', 'find' | 'clear'), or ('all', 'find' | 'clear'). */
  debug(id: string, action?: string): string;
}

/** The same answer straight from a record, for a screen that has the save but no game (the title's menus). */
export function lostFoundProgress(save: Pick<GuideSaveController, 'found'>): LostFoundProgress {
  const items: LostFoundProgressItem[] = lostFound.items.map(({ id, name, area }) => ({ id, name, area, found: save.found(id) }));
  const found = items.filter((item) => item.found).length;
  return { found, total: items.length, complete: found === items.length, items };
}

export function createLostFound({ events, state, save }: LostFoundOptions): LostFoundController {
  return {
    found: (id) => save.found(id),
    progress: () => lostFoundProgress(save),
    /** Why this run cannot log anything, as words for the prompt, or null. */
    get blocked() { return state.assisted ? lostFound.pickup.assisted : null; },
    /** Log an item. False when it is unknown, already logged, or this run does not count. */
    pickUp(id) {
      const item = lostItem(id);
      if (!item || state.assisted || state.over || !save.find(id)) return false;
      save.flush();
      const { found, total, complete } = lostFoundProgress(save);
      events.emit('lostFound', { itemId: id, found, total, complete, pa: lostFound.pa(item.name, found, total) });
      return true;
    },
    /** Developer shortcut: g.lostFound.debug('badge', 'find' | 'clear'), or ('all', 'find' | 'clear'). */
    debug(id, action = 'find') {
      const ids = id === 'all' ? lostFound.items.map((item) => item.id) : lostItem(id) ? [id] : [];
      if (!ids.length || !['find', 'clear'].includes(action)) return "Use g.lostFound.debug(itemId | 'all', 'find' | 'clear')";
      for (const each of ids) action === 'find' ? save.find(each) : save.lose(each);
      save.flush();
      const { found, total } = lostFoundProgress(save);
      events.emit('lostFound', { itemId: null, found, total, complete: found === total });
      return `Lost property: ${found} / ${total}`;
    },
  };
}
