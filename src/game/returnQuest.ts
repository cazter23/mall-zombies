// THE RETURN: the hidden quest that issues Return to Sender, and the return labels that change what it does.
// Numbers, words and the steps themselves: config/returnQuest.ts. One run only: a reset step and a save step in createGame.
//   'returnQuest'  { step, stage, pa? }      a step was completed ('policy' | 'damaged' | 'ticket' | 'called' | 'collect')
//   'returnLabel'  { labelId, fitted?, pa? } a label was issued (by a ticked duty) or fitted at the desk (labelId null = none)
// The signs (game/features/refundSign.js) and the desk (game/features/returnsDesk.js) are the only things that drive it;
// they read `stage`, `signDown`, `served`, `nextLabel` and call `shootSign`, `pullTicket`, `collect`, `cycleLabel`.
import * as THREE from 'three';
import { returnQuest as cfg, returnLabel } from '../config/returnQuest.ts';
import { weapons } from '../config/weapons.ts';
import type { WeaponDefinition } from '../weapons/gunStats.ts';
import { isReturnable } from '../weapons/gunStats.ts';
import { returnToSender } from '../weapons/returnToSender.ts';
import type { ReturnToSenderTarget } from '../weapons/returnToSender.ts';
import type { EventBus } from './events.ts';
import type { PlayerGun } from '../weapons/playerGun.ts';
import type { Wallet } from './wallet.ts';
import type { MascotTypeConfig } from '../config/zombies.ts';

/** Where The Return has got to (the desk's prompt follows it). */
export type ReturnQuestStage = 'policy' | 'damaged' | 'ticket' | 'queue' | 'collect' | 'done';

/** Plain-data Return quest state saved by Save & Quit. */
export interface ReturnQuestSnapshot {
  signs: string[];
  parcel: boolean;
  ticket: boolean;
  served: number;
  issued: boolean;
  labels: string[];
  fitted: string | null;
  lastAmmo: { magazine: number; reserve: number } | null;
}

/** A zombie as the Return quest reads it. */
export interface ReturnQuestZombie {
  position: THREE.Vector3;
  isAlive: boolean;
  state?: string | null;
  type?: {
    height?: number;
    boss?: boolean;
    mascot?: MascotTypeConfig;
    variant?: string;
    id?: string;
    gold?: boolean;
    returnRequired?: boolean;
  } | null;
}

/** The effects methods the Return quest's returns call (fx/effects.js). */
export interface ReturnQuestEffects {
  confetti(point: THREE.Vector3, normal: THREE.Vector3, look: unknown): void;
}

/** The sound method the Return quest's returns call (audio/sound.js, or a test stand-in). */
export interface ReturnQuestSound {
  play(name: string): unknown;
}

/** Options supplied to createReturnQuest. */
export interface ReturnQuestOptions {
  events: EventBus;
  state: { over: boolean };
  player: { position: THREE.Vector3 };
  zombies: { readonly zombies: readonly (ReturnQuestZombie & ReturnToSenderTarget)[] };
  gun: PlayerGun;
  wallet: Pick<Wallet, 'award'>;
  effects: ReturnQuestEffects;
  sound?: ReturnQuestSound | null;
  /** `desk`: the Returns Desk's prompt point (a Vector3), or null in a map without one (steps 2 to 4 then never happen). */
  desk?: THREE.Vector3 | null;
  random?: () => number;
}

/** The Return quest controller returned by createReturnQuest. */
export interface ReturnQuestController {
  readonly stage: ReturnQuestStage;
  signDown(id: string): boolean;
  readonly signsLeft: number;
  readonly parcel: boolean;
  readonly served: number;
  readonly issued: boolean;
  readonly labels: string[];
  readonly fitted: string | null;
  readonly nextLabel: string | null;
  labelName(id: string | null): string;
  /** Step 1: a NO REFUNDS sign was shot. True when that is news. */
  shootSign(id: string): boolean;
  /** Step 3 begins: take a number at the desk. */
  pullTicket(): boolean;
  /** Step 4: the gun, free. Once collected it is reissued free whenever you no longer own one. */
  collect(): boolean;
  /** The desk's label slot: fit the next label held (or none). Returns the label now fitted, or null. */
  cycleLabel(): string | null;
  update(): void;
  serialize(): ReturnQuestSnapshot;
  restore(data: ReturnQuestSnapshot): void;
  /** A blast is over: the next return starts a new one (the gun's 'shot' event calls this; a test returning zombies by hand calls it between blasts). */
  blastDone(): void;
  reset(): void;
  /** Developer shortcut: g.returnQuest.debug('policy' | 'damaged' | 'ticket' | 'called' | 'labels'): jump past a step. */
  debug(step: string): string;
}

const LABEL_IDS = Object.keys(cfg.labels);
const weaponsById: Record<string, WeaponDefinition | undefined> = weapons;

export function createReturnQuest({ events, state, player, zombies, gun, wallet, effects, sound, desk = null, random = () => Math.random() }: ReturnQuestOptions): ReturnQuestController {
  const def = weaponsById[cfg.weaponId];
  if (!def) throw new Error(`returnQuest: unknown weapon "${cfg.weaponId}"`);
  const signs = new Set<string>(); // sign ids shot down
  let parcel = false; // step 2 done: damaged goods are on the tray
  let ticket = false; // step 3 begun: a number was taken
  let served = 0; // kills near the desk since
  let issued = false; // step 4 done at least once
  let lastAmmo: { magazine: number; reserve: number } | null = null; // { magazine, reserve } of the gun while carried: a reissue comes back with that, never fuller
  const labels = new Set<string>(); // label ids held
  let fitted: string | null = null; // the label on the gun, or null
  let applying = false; // a label is returning more zombies: their 'kill' events must not start it again
  // One blast returns a crowd, so a label's extra returns (Chain Return, Product Recall) and Full Refund's round back happen once per BLAST, not once
  // per zombie: these are set by the blast's first return and cleared by its 'shot' event (which comes after the blast's kills).
  let extraReturnsUsed = false;
  let ammoRollUsed = false;

  const stage = (): ReturnQuestStage => (issued ? 'done'
    : ticket && served >= cfg.ticket.number ? 'collect'
      : ticket ? 'queue'
        : parcel ? 'ticket'
          : signs.size >= cfg.signs.length ? 'damaged' : 'policy');
  const done = (step: 'policy' | 'damaged' | 'ticket' | 'called' | 'collect', pa?: { kicker: string; text: string; keep?: boolean }): void => {
    events.emit('returnQuest', { step, stage: stage(), ...(pa ? { pa } : {}) });
  };
  const nearDesk = (position: THREE.Vector3, radius: number): boolean => !!desk && Math.abs(position.y - desk.y) <= cfg.levelTolerance
    && Math.hypot(position.x - desk.x, position.z - desk.z) <= radius;

  // --- Step 3: kills near the desk while a number is held -------------------------------------------------------
  // --- Labels: act on what the gun returns -----------------------------------------------------------------------
  events.on('kill', ({ zombie, weaponId, source }) => {
    if (state.over || !zombie) return;
    if (stage() === 'queue' && !zombie.noRewards && nearDesk(player.position, cfg.ticket.queueRadius)) {
      served += 1;
      if (served >= cfg.ticket.number) done('called', cfg.pa.called(cfg.ticket.number));
    }
    // A fitted label: only a zombie this gun returned directly (not a boss or Mascot it wore down, not a stuffing's burn).
    if (applying || !fitted || weaponId !== cfg.weaponId || source !== 'gun' || zombie.type?.boss || zombie.type?.mascot) return;
    applying = true;
    try { applyLabel(zombie); } finally { applying = false; }
  });

  const blastDone = (): void => { extraReturnsUsed = false; ammoRollUsed = false; };
  events.on('shot', ({ weaponId }) => { if (weaponId === cfg.weaponId) blastDone(); });

  const kindOf = (zombie: ReturnQuestZombie): string => `${zombie.type?.variant ?? zombie.type?.id}${zombie.type?.gold ? '+gold' : ''}`;
  function nearby(origin: ReturnQuestZombie, radius: number, test: (z: ReturnQuestZombie) => boolean = () => true): (ReturnQuestZombie & ReturnToSenderTarget)[] {
    return zombies.zombies
      .filter((z) => z !== origin && z.isAlive && isReturnable(z) && test(z)
        && Math.abs(z.position.y - origin.position.y) <= cfg.levelTolerance
        && Math.hypot(z.position.x - origin.position.x, z.position.z - origin.position.z) <= radius)
      .sort((a, b) => a.position.distanceToSquared(origin.position) - b.position.distanceToSquared(origin.position));
  }
  function alsoReturn(list: readonly (ReturnQuestZombie & ReturnToSenderTarget)[]): void {
    for (const zombie of list) {
      const point = zombie.position.clone();
      point.y += (zombie.type?.height ?? 0) * 0.6;
      returnToSender(zombie, { effects, sound, point });
    }
  }
  function applyLabel(zombie: ReturnQuestZombie): void {
    if (!fitted) return;
    const label = cfg.labels[fitted];
    if (fitted === 'chain' || fitted === 'recall') {
      if (extraReturnsUsed) return; // (once per blast: from the first zombie it returned)
      extraReturnsUsed = true;
      if (fitted === 'chain') alsoReturn(nearby(zombie, label.radius ?? 0).slice(0, label.count));
      else {
        const kind = kindOf(zombie);
        alsoReturn(nearby(zombie, label.radius ?? 0, (z) => kindOf(z) === kind).slice(0, label.count));
      }
    } else if (fitted === 'refund') {
      wallet.award(label.points ?? 0); // (every zombie returned pays)
      const weapon = gun.def.id === cfg.weaponId ? gun.weapon : null;
      if (weapon && !ammoRollUsed) {
        ammoRollUsed = true; // (one chance of a round back per blast)
        // (Up to the cap, and never DOWN to it: a reserve above the cap is legal, e.g. after the Fanny Pack comes off.)
        if (random() < (label.ammoChance ?? 0)) weapon.reserve = Math.max(weapon.reserve, Math.min(weapon.reserveCap, weapon.reserve + 1));
      }
    }
  }

  // A ticked working duty issues its label. (Line 4, leaving, has none.)
  events.on('closingLine', ({ line }) => {
    const id = LABEL_IDS.find((labelId) => cfg.labels[labelId].duty === line);
    if (!id || labels.has(id) || state.over) return;
    labels.add(id);
    events.emit('returnLabel', { labelId: id, pa: cfg.labelPa(cfg.labels[id].name) });
  });

  // What the label slot would fit next: the labels held, in order, then back to none.
  const cycle = (): (string | null)[] => [null, ...LABEL_IDS.filter((id) => labels.has(id))];
  const nextLabel = (): string | null => { const order = cycle(); return order[(order.indexOf(fitted) + 1) % order.length]; };

  return {
    get stage() { return stage(); },
    signDown: (id) => signs.has(id),
    get signsLeft() { return cfg.signs.length - signs.size; },
    get parcel() { return parcel; },
    get served() { return served; },
    get issued() { return issued; },
    get labels() { return LABEL_IDS.filter((id) => labels.has(id)); },
    get fitted() { return fitted; },
    get nextLabel() { return nextLabel(); },
    labelName: (id) => (id ? cfg.labels[id].name : cfg.plainName),

    /** Step 1: a NO REFUNDS sign was shot. True when that is news. */
    shootSign(id) {
      if (state.over || signs.has(id) || !cfg.signs.some((sign) => sign.id === id)) return false;
      signs.add(id);
      if (signs.size === cfg.signs.length) done('policy', cfg.pa.policy);
      return true;
    },
    /** Step 3 begins: take a number at the desk. */
    pullTicket() {
      if (state.over || stage() !== 'ticket') return false;
      ticket = true;
      served = 0;
      done('ticket', cfg.pa.ticket(cfg.ticket.number));
      return true;
    },
    /** Step 4: the gun, free. Once collected it is reissued free whenever you no longer own one. */
    collect() {
      if (state.over || !['collect', 'done'].includes(stage()) || gun.owns(def.id) || gun.away?.def.id === def.id) return false;
      const first = !issued;
      issued = true;
      gun.give(def);
      // A reissue comes back with what the last one had: ammo is the desk's to sell, not a free full load for swapping it out.
      const ammo = lastAmmo;
      const reissued = !first && ammo ? gun.weaponFor?.(def.id) : null;
      if (reissued && ammo) {
        reissued.magazine = Math.min(reissued.magazine, ammo.magazine);
        reissued.reserve = Math.min(reissued.reserve, ammo.reserve);
      }
      if (first) done('collect', cfg.pa.collect);
      return true;
    },
    /** The desk's label slot: fit the next label held (or none). Returns the label now fitted, or null. */
    cycleLabel() {
      if (state.over || !labels.size) return fitted;
      fitted = nextLabel();
      events.emit('returnLabel', { labelId: fitted, fitted: true });
      return fitted;
    },

    // Step 2: a charging zombie crashed near the desk (the Cart Pusher, or Officer Kettle).
    update() {
      const carried = gun.weaponFor?.(def.id); // (while you carry it: what a reissue will come back with)
      if (carried) lastAmmo = { magazine: carried.magazine, reserve: carried.reserve };
      if (state.over || stage() !== 'damaged') return;
      if (zombies.zombies.some((z) => z.isAlive && z.state === 'crashed' && nearDesk(z.position, cfg.crash.radius))) {
        parcel = true;
        done('damaged', cfg.pa.damaged);
      }
    },

    serialize() {
      return { signs: [...signs], parcel, ticket, served, issued, labels: [...labels], fitted, lastAmmo };
    },
    restore(data) {
      this.reset();
      for (const id of data.signs ?? []) if (cfg.signs.some((sign) => sign.id === id)) signs.add(id);
      parcel = !!data.parcel; ticket = !!data.ticket; served = data.served ?? 0; issued = !!data.issued;
      for (const id of data.labels ?? []) if (returnLabel(id)) labels.add(id);
      fitted = data.fitted !== null && labels.has(data.fitted) ? data.fitted : null;
      lastAmmo = data.lastAmmo ? { ...data.lastAmmo } : null; // (none in an older save: a reissue is full, as it was)
    },
    /** A blast is over: the next return starts a new one (the gun's 'shot' event calls this; a test returning zombies by hand calls it between blasts). */
    blastDone,
    reset() {
      signs.clear();
      parcel = ticket = issued = false;
      lastAmmo = null;
      extraReturnsUsed = ammoRollUsed = false;
      served = 0;
      labels.clear();
      fitted = null;
    },
    /** Developer shortcut: g.returnQuest.debug('policy' | 'damaged' | 'ticket' | 'called' | 'labels'): jump past a step. */
    debug(step) {
      if (step === 'labels') { for (const id of LABEL_IDS) labels.add(id); return 'Labels: ' + LABEL_IDS.join(', '); }
      const order = ['policy', 'damaged', 'ticket', 'called'];
      const upTo = order.indexOf(step);
      if (upTo < 0) return "Use g.returnQuest.debug('policy' | 'damaged' | 'ticket' | 'called' | 'labels')";
      for (const sign of cfg.signs) signs.add(sign.id);
      if (upTo >= 1) parcel = true;
      if (upTo >= 2) ticket = true;
      if (upTo >= 3) served = cfg.ticket.number;
      return 'Return quest: ' + stage();
    },
  };
}
