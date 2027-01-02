// =============================================================================
// A TEST RANGE BENCH FORM (debug mode): the menu behind the armory bench (armory.js) and the zombie pen's console (pen.js).
// Hold F at the bench and a form opens: pages of columns; left / right move between columns (and pages), up / down pick, confirm applies
// the highlighted choice at once, back closes. Like the fitting-room picker the world does not stop: while it is open the player stands
// still (state.menu) and the gun holds. It closes on a hit, death, or moving away. A choice that goes through marks the run assisted
// (createGame state.assisted): a debug tool's run is not one for the records.
//
// DOM-free (the tests drive it); ui/benchForm.js draws `view`.
//   const form = createBenchForm({ position, normal, menu, kicker, prompt: { kind, id, label, detail }, columns: (ctx) => [...] })
//     a column: { page, id, name, options() -> [{ id, name, color?, available?, note? }], current() -> id | null,
//                 apply(id) -> the message to show (throw to refuse: the error's message is shown), resetsCursors? }
//   form.connect(ctx)   ctx: { input, state, events, sound, player, interactions, ...whatever the columns use }
//   form.open() / close() / update(dt) / isOpen / view / columns / choose(columnId, optionId) (tests: as the keys would)
// =============================================================================

import { feel } from '../../config/feel.ts';
import { createMenuNav, GAME_MENU_ACTIONS } from '../../core/menuNav.ts';
import type { MenuNavInput } from '../../core/menuNav.ts';
import type { BenchFormViewData } from '../../ui/benchForm.ts';

export interface BenchFormPoint {
  x: number;
  y?: number;
  z: number;
}

export interface BenchFormOption {
  id: string;
  name: string;
  color?: number | null;
  available?: boolean;
  note?: string;
}

export interface BenchFormColumn {
  page: string;
  id: string;
  name: string;
  options(): BenchFormOption[];
  current(): string | null;
  apply(id: string): string | void | null | undefined;
  resetsCursors?: boolean;
}

export interface BenchFormColumnSummary {
  page: string;
  id: string;
  name: string;
}

export interface BenchFormEvents {
  on(name: string, fn: () => void): unknown;
}

export interface BenchFormSound {
  play?(name: string): unknown;
}

export interface BenchFormState {
  menu: string | null;
  assisted?: boolean;
}

export interface BenchFormPlayer {
  position: BenchFormPoint;
}

export interface BenchFormInteraction {
  kind: string;
  id: string;
  label: string;
  title: string;
  detail: string;
  verb: string;
  priceLabel: string;
  cost: number;
  quiet: boolean;
  position: BenchFormPoint;
  normal: BenchFormPoint;
  available(): boolean;
  use(): void;
}

export interface BenchFormInteractions {
  add(interaction: BenchFormInteraction): unknown;
}

export interface BenchFormContext {
  input: MenuNavInput;
  state: BenchFormState;
  events: BenchFormEvents;
  sound?: BenchFormSound | null;
  player: BenchFormPlayer;
  interactions?: BenchFormInteractions | null;
}

export interface BenchFormPrompt<Ctx extends BenchFormContext = BenchFormContext> {
  kind: string;
  id: string;
  label: string;
  detail: string;
  title?(ctx: Ctx): string;
}

export interface BenchFormOptions<Ctx extends BenchFormContext = BenchFormContext> {
  position: BenchFormPoint;
  normal: BenchFormPoint;
  menu: string;
  kicker: string;
  prompt: BenchFormPrompt<Ctx>;
  columns: (ctx: Ctx) => BenchFormColumn[];
}

export interface BenchForm<Ctx extends BenchFormContext = BenchFormContext> {
  readonly isOpen: boolean;
  readonly columns: BenchFormColumnSummary[];
  readonly view: BenchFormViewData | null;
  connect(gameContext: Ctx): void;
  open(): void;
  close(): void;
  update(dt?: number): void;
  choose(columnId: string, optionId: string): string;
}

const TICK = 1 / feel.simulation.tickRate;
const CLOSE_DISTANCE = 3; // metres from the bench: walking (or being pushed) further closes the form

export function createBenchForm<Ctx extends BenchFormContext = BenchFormContext>({
  position,
  normal,
  menu,
  kicker,
  prompt,
  columns: buildColumns,
}: BenchFormOptions<Ctx>): BenchForm<Ctx> {
  let ctx: Ctx | null = null;
  let COLUMNS: BenchFormColumn[] = [];
  let PAGES: string[] = [];
  let open = false;
  let column = 0;
  let cursor: Record<string, string | null> = {}; // column id -> highlighted option id
  let message = '';
  const nav = createMenuNav({ actions: GAME_MENU_ACTIONS });

  function setOpen(value: boolean): void {
    if (open === value) return;
    open = value;
    if (!ctx) return;
    if (value) ctx.state.menu = menu;
    else if (ctx.state.menu === menu) ctx.state.menu = null;
  }

  function resetCursors(): void {
    cursor = Object.fromEntries(COLUMNS.map((c) => [c.id, c.current() ?? c.options()[0]?.id ?? null]));
  }

  function moveItem(step: number): void {
    const col = COLUMNS[column];
    const ids = col.options().map((o) => o.id);
    if (!ids.length) return;
    const current = cursor[col.id];
    const at = Math.max(0, current == null ? -1 : ids.indexOf(current));
    cursor[col.id] = ids[(at + step + ids.length) % ids.length];
  }

  function confirm(): void {
    if (!ctx) return;
    const col = COLUMNS[column];
    const option = col.options().find((o) => o.id === cursor[col.id]);
    if (!option || option.available === false) {
      ctx.sound?.play?.('denied');
      message = option?.note || '';
      return;
    }
    try {
      message = col.apply(option.id) ?? '';
    } catch (error) { // (a combination the game refuses, e.g. a warranty effect a gun has nothing for: say so, change nothing more)
      ctx.sound?.play?.('denied');
      message = error instanceof Error ? error.message : String(error);
      return;
    }
    ctx.state.assisted = true;
    ctx.sound?.play?.('purchase');
    if (col.resetsCursors) resetCursors(); // (e.g. a new gun: every other column now offers what it has)
  }

  const form: BenchForm<Ctx> = {
    get isOpen(): boolean { return open; },
    /** The columns, for tests: [{ page, id, name }]. */
    get columns(): BenchFormColumnSummary[] { return COLUMNS.map(({ page, id, name }) => ({ page, id, name })); },

    connect(gameContext: Ctx): void {
      ctx = gameContext;
      COLUMNS = buildColumns(ctx);
      PAGES = [...new Set(COLUMNS.map((c) => c.page))];
      ctx.events.on('playerHit', () => setOpen(false));
      ctx.events.on('playerDeath', () => setOpen(false));
      ctx.events.on('runReset', () => setOpen(false));
      ctx.interactions?.add({
        kind: prompt.kind, id: prompt.id, label: prompt.label, title: prompt.label, detail: prompt.detail,
        verb: 'open', priceLabel: 'Free', cost: 0, quiet: true,
        position, normal,
        available: () => true,
        use: () => form.open(),
      });
    },

    open(): void {
      if (!ctx) return;
      resetCursors();
      message = '';
      nav.prime(ctx.input);
      setOpen(true);
    },
    close(): void { setOpen(false); },

    /** Press handling while open (the fixed tick: the range's update). */
    update(dt = TICK): void {
      if (!open || !ctx) return;
      const p = ctx.player.position;
      if (Math.hypot(p.x - position.x, p.z - position.z) > CLOSE_DISTANCE) { setOpen(false); return; }
      const step = nav.read(ctx.input, dt);
      if (step.back) { setOpen(false); return; }
      if (step.x) column = (column + step.x + COLUMNS.length) % COLUMNS.length;
      if (step.y) moveItem(step.y);
      if (step.confirm) confirm();
    },

    /** Test hook: pick an option in a column and confirm it, as the keys would. Returns the message. */
    choose(columnId: string, optionId: string): string {
      column = COLUMNS.findIndex((c) => c.id === columnId);
      cursor[columnId] = optionId;
      confirm();
      return message;
    },

    /** What ui/benchForm.js draws. Null while closed. */
    get view(): BenchFormViewData | null {
      if (!open || !ctx) return null;
      const page = COLUMNS[column].page;
      return {
        kicker,
        title: prompt.title?.(ctx) ?? prompt.label,
        page,
        pages: PAGES.map((name) => ({ name, active: name === page })),
        message,
        columns: COLUMNS.filter((c) => c.page === page).map((c) => {
          const current = c.current();
          return {
            id: c.id, name: c.name, active: c === COLUMNS[column],
            items: c.options().map((o) => ({
              id: o.id, name: o.name, color: o.color ?? null, available: o.available !== false, note: o.note ?? '',
              current: o.id === current, selected: o.id === cursor[c.id],
            })),
          };
        }),
      };
    },
  };
  return form;
}
