import type * as THREE from 'three';
import type { BossId } from '../config/bosses.ts';
import { closingTime as config } from '../config/closingTime.ts';
import type { ClosingTimeDutyLine, ClosingTimeKeyLine, ClosingTimePaLine } from '../config/closingTime.ts';
import { createFloorPickups, pickupDirection } from './floorPickups.js';
import type { EventBus } from './events.ts';
import type { ColliderList } from '../player/vault.ts';

/** One line of Closing Time's checklist: a duty line (needs a count) or the leaving key line. */
export type ClosingLine = ClosingTimeDutyLine | ClosingTimeKeyLine;

/** The player fields Closing Time reads. */
export interface ClosingTimePlayer {
  position: THREE.Vector3;
  prevPosition?: THREE.Vector3;
  yaw: number;
}

/** The key view Closing Time drives. */
export interface ClosingTimeView {
  drop(bossId: string, position: THREE.Vector3): void;
  remove(bossId: string): void;
  update(dt: number): void;
}

/** The game state fields Closing Time reads. */
export interface ClosingTimeState {
  over: boolean;
  won: boolean;
  closingQuest?: boolean;
}

/** The rounds fields Closing Time reads. */
export interface ClosingTimeRounds {
  readonly round: number;
}

/** The boss director fields Closing Time uses. */
export interface ClosingTimeBosses {
  book(round: number, bossId: BossId): boolean;
}

/** The stats field Closing Time modifies on overtime. */
export interface ClosingTimeStats {
  killPayMultiplier: number;
}

/** Options supplied to createClosingTime. */
export interface ClosingTimeOptions {
  events: EventBus;
  player: ClosingTimePlayer;
  colliders: ColliderList;
  state: ClosingTimeState;
  view: ClosingTimeView;
  rounds: ClosingTimeRounds;
  bosses: ClosingTimeBosses;
  stats?: ClosingTimeStats | null;
  getOvertimeRound?: () => number;
}

/** A missing duty's info (a checklist line with its boss id). */
export interface ClosingTimeDutySummary extends ClosingTimeDutyLine {
  bossId: string;
}

/** One checklist entry with its live done/count state. */
export interface ClosingTimeChecklistEntry {
  bossId: string;
  duty: string;
  key: string;
  needed?: number;
  place?: string;
  promptCount?: (progress: string) => string;
  done: boolean;
  count?: number;
}

/** A key lying on the floor. */
export interface ClosingTimePickup {
  bossId: string;
  position: THREE.Vector3;
}

/** Direction info for a HUD key marker. */
export interface ClosingTimeMarkerDirection {
  meters: number;
  bearing: number;
  floor: string | null;
}

/** A key marker for the HUD. */
export interface ClosingTimeMarker extends ClosingTimeMarkerDirection {
  name: string;
}

/** Plain-data Closing Time state saved by Save & Quit. */
export interface ClosingTimeSnapshot {
  drops: [string, number[] | null][];
  held: string[];
  completed: string[];
  counts: [string, number][];
  briefingIn: number | null;
  briefed: boolean;
  validated: boolean;
  closingRound: number | null;
  lastCustomerDefeated: boolean;
}

/** The Closing Time controller returned by createClosingTime. */
export interface ClosingTimeController {
  readonly healthMultiplier: number;
  readonly done: number;
  hasKey(bossId: string): boolean;
  isDone(bossId: string): boolean;
  readonly missingKeys: string[];
  readonly missingDuties: ClosingTimeDutySummary[];
  readonly readyToValidate: boolean;
  readonly validated: boolean;
  readonly closingRound: number | null;
  isClosingRound(round: number): boolean;
  readonly lastCustomerDefeated: boolean;
  readonly readyToLeave: boolean;
  readonly nextStep: string | null;
  dutyProgress(bossId: string): string | null;
  completeLeaving(): boolean;
  readonly checklist: ClosingTimeChecklistEntry[];
  readonly pickups: ClosingTimePickup[];
  readonly markers: Record<string, ClosingTimeMarker>;
  update(dt: number): void;
  serialize(): ClosingTimeSnapshot;
  restore(data: ClosingTimeSnapshot): void;
  reset(): void;
  debug(mode?: string, bossId?: string, at?: THREE.Vector3): string;
}

interface ClosingFloorPickups {
  findPosition(at: THREE.Vector3): THREE.Vector3 | null;
  reached(player: ClosingTimePlayer, position: THREE.Vector3): boolean;
  clearLine(a: THREE.Vector3, b: THREE.Vector3): boolean;
}

interface ClosingProgressDuty {
  open: (key: string, needed: number) => ClosingTimePaLine;
  complete: ClosingTimePaLine;
}

function isDutyLine(line: ClosingLine): line is ClosingTimeDutyLine {
  return 'needed' in line;
}

// stats: the player's stats object (overtime's kill pay is multiplied into it). getOvertimeRound: () => how many overtime
// rounds have begun (0 before overtime; the first overtime round is 1), worked out by createGame from the round number
// and the saved `overtimeFrom`, so a loaded overtime run gets the right health with no counter of its own to save.
export function createClosingTime({
  events,
  player,
  colliders,
  state,
  view,
  rounds,
  bosses,
  stats = null,
  getOvertimeRound = () => 0,
}: ClosingTimeOptions): ClosingTimeController {
  const floor: ClosingFloorPickups = createFloorPickups(colliders);
  const lines: [string, ClosingLine][] = Object.entries(config.lines);
  const lineById = new Map<string, ClosingLine>(lines);
  const dutyLabelById = new Map<string, string>(Object.entries(config.objective.duty));
  const total = lines.length;
  const leavingEntry = lines.find(([, line]) => !isDutyLine(line) || !line.needed);
  if (!leavingEntry) throw new Error('closingTime config is missing its leaving line');
  const leavingLine = leavingEntry[0]; // line 4: no duty count, it is ticked by the win
  const drops = new Map<string, THREE.Vector3 | null>(); // boss id -> floor position (null while waiting for safe floor)
  const held = new Set<string>();
  const completed = new Set<string>();
  const counts = new Map<string, number>(); // opened duties that take more than a key
  let briefingIn: number | null = null; // seconds until the PA introduces the checklist (null: not waiting)
  let closingRound: number | null = null;
  let lastCustomerDefeated = false;
  let validated = false; // paid once per run; restored silently by Save & Quit
  let briefed = false; // once per run
  const progressDuties: Record<string, ClosingProgressDuty | undefined> = {
    janitor: { open: config.pa.openFountain, complete: config.pa.completeFountain },
    guard: { open: config.pa.openNightSafe, complete: config.pa.completeNightSafe },
    manager: { open: config.pa.openLastOrders, complete: config.pa.completeLastOrders },
  };

  function place(bossId: string, position: THREE.Vector3): void {
    const line = lineById.get(bossId);
    if (!line) return;
    drops.set(bossId, position);
    view.drop(bossId, position);
    events.emit('closingKeyDrop', { bossId, position: position.clone(), pa: config.pa.drop(line.key) });
  }

  // (An arena run has no Closing Time: state.closingQuest is false there, so no key ever drops.)
  function available(bossId: string): boolean {
    return state.closingQuest !== false && Object.hasOwn(config.lines, bossId) && !held.has(bossId) && !drops.has(bossId);
  }

  function drop(bossId: string, at: THREE.Vector3): boolean {
    if (state.over || !available(bossId)) return false;
    const position = floor.findPosition(at) ?? (at === player.position ? null : floor.findPosition(player.position));
    if (position) place(bossId, position);
    else drops.set(bossId, null); // e.g. the player is mid-air; retry at their feet on a later tick
    return true;
  }

  function collect(bossId: string): boolean {
    if (state.over || held.has(bossId)) return false;
    const line = lineById.get(bossId);
    if (!line) return false;
    const { key } = line;
    drops.delete(bossId);
    view.remove(bossId);
    held.add(bossId);
    const progress = progressDuties[bossId];
    if (progress) counts.set(bossId, 0);
    // A key never ticks a line by itself: lines 1 to 3 have a duty, and line 4 (the Van Keys) is ticked by the win.
    events.emit('closingKey', { bossId, pa: progress ? progress.open(key, isDutyLine(line) ? line.needed : 0) : config.pa.vanKeys(key) });
    return true;
  }

  events.on('bossDefeated', ({ zombie }) => {
    const bossId = zombie.type?.id;
    if (!bossId) return;
    if (!state.over && bossId === config.finale.bossId && validated) lastCustomerDefeated = true;
    drop(bossId, zombie.position);
  });
  events.on('closingValidated', ({ round }) => {
    if (state.over || !validated || closingRound !== null) return;
    closingRound = round + config.finale.roundOffset;
    bosses.book(closingRound, config.finale.bossId as BossId);
  });
  events.on('bossVanished', ({ zombie }) => {
    const bossId = zombie.type?.id;
    if (bossId) drop(bossId, player.position);
  });
  function advance(line: string): void {
    if (state.over || !counts.has(line) || completed.has(line)) return;
    const entry = lineById.get(line);
    if (!entry || !isDutyLine(entry)) return;
    const { needed } = entry;
    const count = (counts.get(line) ?? 0) + 1;
    counts.set(line, count);
    if (count === needed) completed.add(line);
    events.emit('closingProgress', { line, count, needed });
    if (count === needed) {
      const dutyPa = progressDuties[line]?.complete;
      if (dutyPa) events.emit('closingLine', { line, done: completed.size, total, pa: dutyPa });
      else events.emit('closingLine', { line, done: completed.size, total });
    }
  }

  // The PA introduces the checklist once per run, shortly after the run's opening line (round 1's announcement).
  events.on('roundStart', ({ round }) => {
    if (round === 1 && !briefed && briefingIn === null && state.closingQuest !== false) briefingIn = config.briefing.delaySeconds;
  });

  events.on('fountainKill', () => advance('janitor'));
  events.on('ritualCollect', () => advance('manager'));
  events.on('purchase', ({ kind, id }) => {
    if (kind === 'closing' && id === 'nightSafe') advance('guard');
    if (kind === 'closing' && id === 'validation' && !state.over && !state.won && !validated && readyToValidate()) {
      validated = true;
      events.emit('closingValidated', { round: rounds.round, pa: config.pa.validated });
    }
  });

  function readyToValidate(): boolean {
    return held.size === total && lines.every(([id, line]) => !isDutyLine(line) || !line.needed || completed.has(id));
  }
  // Overtime pay: once, when overtime starts. Deliberately not on 'runLoaded' or in restore(): the stats object is saved as
  // it is (the x1.25 included), and Play again's stats reset puts the multiplier back to 1.
  events.on('overtimeStart', () => {
    if (stats) stats.killPayMultiplier *= config.overtime.killPay;
  });

  return {
    // The health multiplier for a zombie spawned now (the zombie manager reads it on every spawn): 1 before overtime.
    get healthMultiplier() {
      return Math.pow(config.overtime.healthPerRound, Math.max(0, getOvertimeRound()));
    },
    get done() { return completed.size; },
    hasKey(bossId) { return held.has(bossId); },
    isDone(bossId) { return completed.has(bossId); },
    get missingKeys() { return lines.filter(([id]) => !held.has(id)).map(([, line]) => line.key); },
    // Lines 1 to 3 that are not ticked yet (line 4 is leaving itself, so it is never "missing").
    get missingDuties() {
      const missing: ClosingTimeDutySummary[] = [];
      for (const [bossId, line] of lines) {
        if (isDutyLine(line) && line.needed && !completed.has(bossId)) missing.push({ bossId, ...line });
      }
      return missing;
    },
    // Parking validation needs every key and the first three duties; the van also needs the Last Customer defeated.
    get readyToValidate() { return readyToValidate(); },
    get validated() { return validated; },
    get closingRound() { return closingRound; },
    isClosingRound(round) { return round === closingRound; },
    get lastCustomerDefeated() { return lastCustomerDefeated; },
    get readyToLeave() { return readyToValidate() && validated && lastCustomerDefeated; },
    // The one thing to do next, as text for the HUD (config.objective; first match wins), or null once the shift is won.
    get nextStep() {
      const text = config.objective;
      if (state.won) return null;
      for (const [bossId, position] of drops) {
        if (!position) continue;
        const line = lineById.get(bossId);
        if (line) return text.collect(line.key);
      }
      for (const [bossId, line] of lines) {
        if (!isDutyLine(line) || !line.needed || !held.has(bossId) || completed.has(bossId)) continue;
        const progress = counts.get(bossId);
        const count = progress !== undefined ? ` ${config.lineProgress(progress, line.needed)}` : '';
        const label = dutyLabelById.get(bossId) ?? line.duty;
        return label + count;
      }
      if (validated) return lastCustomerDefeated ? text.leave : text.lastCustomer; // (validating needs every key and duty)
      if (readyToValidate()) return text.validate;
      return held.size ? text.keys : text.waiting;
    },
    // A duty's count as text ("3/12") while its key is held and its line is still open, else null (the fountain switch's prompt).
    dutyProgress(bossId) {
      const line = lineById.get(bossId);
      const count = counts.get(bossId);
      if (!line || !isDutyLine(line) || count === undefined || completed.has(bossId)) return null;
      return config.lineProgress(count, line.needed);
    },
    // Line 4 ("Car park cleared") is the win itself: createGame's onRunWon ticks it here, once, so `done`, the
    // 'closingLine' event and the run summary are right without any help from the browser side.
    completeLeaving() {
      if (completed.has(leavingLine)) return false;
      completed.add(leavingLine);
      events.emit('closingLine', { line: leavingLine, done: completed.size, total });
      return true;
    },
    get checklist() {
      const list: ClosingTimeChecklistEntry[] = [];
      for (const [bossId, line] of lines) {
        list.push({
          bossId, ...line, done: completed.has(bossId),
          ...(counts.has(bossId) ? { count: counts.get(bossId) } : {}),
        });
      }
      return list;
    },
    get pickups() {
      const list: ClosingTimePickup[] = [];
      for (const [bossId, position] of drops) {
        if (position) list.push({ bossId, position: position.clone() });
      }
      return list;
    },
    get markers() {
      const markers: Record<string, ClosingTimeMarker> = {};
      for (const [bossId, position] of drops) {
        if (!position) continue;
        const line = lineById.get(bossId);
        if (!line) continue;
        const direction: ClosingTimeMarkerDirection = pickupDirection(player, position, config.marker);
        markers[bossId] = { name: line.key, ...direction };
      }
      return markers;
    },
    update(dt) {
      if (state.over) return;
      if (briefingIn !== null && (briefingIn -= dt) <= 0) {
        briefingIn = null;
        briefed = true;
        events.emit('closingBriefing', { pa: config.pa.briefing });
      }
      for (const [bossId, position] of drops) {
        if (position) {
          if (floor.reached(player, position)) collect(bossId);
        } else {
          const fallback = floor.findPosition(player.position);
          if (fallback) place(bossId, fallback);
        }
      }
      view.update(dt);
    },
    // Save & Quit (game/saveGame.ts): the checklist as it stood at the round's start, keys still on the floor included (a
    // key drops only once per run, so a save must never lose one). restore() puts them back without the PA lines.
    serialize() {
      return {
        drops: [...drops].map(([bossId, position]): [string, number[] | null] => [bossId, position ? position.toArray() : null]),
        held: [...held], completed: [...completed], counts: [...counts], briefingIn, briefed, validated, closingRound, lastCustomerDefeated,
      };
    },
    restore(data) {
      this.reset();
      for (const [bossId, at] of data.drops) {
        if (!at) { drops.set(bossId, null); continue; } // (placed at the player's feet on a later tick)
        const position = player.position.clone().fromArray(at);
        drops.set(bossId, position);
        view.drop(bossId, position);
      }
      for (const id of data.held) held.add(id);
      for (const id of data.completed) completed.add(id);
      for (const [id, count] of data.counts) counts.set(id, count);
      briefingIn = data.briefingIn;
      briefed = data.briefed;
      validated = data.validated;
      closingRound = data.closingRound;
      lastCustomerDefeated = data.lastCustomerDefeated;
    },
    reset() {
      for (const bossId of drops.keys()) view.remove(bossId);
      drops.clear();
      held.clear();
      completed.clear();
      counts.clear();
      briefingIn = null;
      briefed = false;
      validated = false;
      closingRound = null;
      lastCustomerDefeated = false;
    },
    debug(mode = 'drop', bossId, at = player.position) {
      if (state.over) return 'The shift has ended';
      if (mode !== 'drop' && mode !== 'grant') return 'Use closing, drop or grant, and an optional boss id';
      bossId ??= lines.find(([id]) => mode === 'drop' ? available(id) : !held.has(id))?.[0];
      if (!bossId) return 'No closing keys left to ' + mode;
      const line = lineById.get(bossId);
      if (!line) return 'Unknown closing boss: ' + bossId;
      const changed = mode === 'grant' ? collect(bossId) : drop(bossId, at);
      return (changed ? (mode === 'grant' ? 'Granted ' : 'Dropped ') : 'Already issued: ') + line.key;
    },
  };
}
