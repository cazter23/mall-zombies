// =============================================================================
// WEAPON STATE
// Ammo, fire rate, and reloading for one gun. Pure state: it decides WHEN a
// shot goes off; playerGun.ts decides what the shot hits and shows the effects.
// Runs on the fixed game tick.
// =============================================================================

import { createFuel, tickFuel, resetFuel } from './fuel.ts';
import type { FuelController } from './fuel.ts';
import type { PlayerStats } from '../player/stats.ts';
import type { WeaponDefinition } from './gunStats.ts';

/** The player stats Weapon reads. */
export type WeaponOwnerStats = Pick<PlayerStats, 'reloadSpeed'> & Partial<Pick<PlayerStats, 'reserveMultiplier'>>;

/** A gun definition with the fields Weapon's timing/ammo state needs. */
export interface WeaponStateDefinition extends WeaponDefinition {
  magazineSize: number;
  startingReserve: number;
  fireInterval: number;
  fireBuffer: number;
  reloadTime: number;
}

/** The phase of a shell-by-shell reload. */
export type ReloadPhase = 'start' | 'shell' | 'end';

/** What a Weapon update can report. */
export type WeaponUpdateResult = 'fire' | 'empty' | null;

/** Input for a normal Weapon tick. */
export interface WeaponUpdateInput {
  triggerPressed?: boolean;
  triggerHeld?: boolean;
  reloadPressed?: boolean;
  blocked?: boolean;
  reloadPaused?: boolean;
}

/** Input for a fuel-tank Weapon tick. */
export interface WeaponFuelUpdateInput {
  triggerPressed?: boolean;
  triggerHeld?: boolean;
  blocked?: boolean;
}

/** The ammo/timing state saved for one carried gun. */
export interface WeaponSnapshot {
  magazine: number;
  reserve: number;
  unloaded: number;
  peakMagazineSize: number;
}

export class Weapon {
  declare fuel: FuelController;
  declare burstRemaining: number;
  declare chargeTimer: number;
  declare lastChargeRatio: number;
  declare justStartedCharging: boolean;
  declare reloadPhase: ReloadPhase | null;
  declare reloadQueued: boolean;
  declare def: WeaponStateDefinition;
  declare stats: WeaponOwnerStats;
  declare magazine: number;
  declare reserve: number;
  declare unloaded: number;
  declare peakMagazineSize: number;
  declare cooldown: number;
  declare fireRequest: number;
  declare reloadTimer: number;
  declare reloadDuration: number;

  constructor(def: WeaponDefinition, stats: WeaponOwnerStats) {
    this.fuel = createFuel(); // timing for a gun with a tank (def.fuel: the Leaf Blower), see fuel.ts; its level is `magazine`
    this.burstRemaining = 0;
    this.chargeTimer = 0; // seconds spent charging the current shot (fireMode: 'charge')
    this.lastChargeRatio = 1; // 0..1 charge level of the most recently fired shot
    this.justStartedCharging = false; // true on the tick a charge begins (triggers charge sound)
    this.reloadPhase = null; // shell-by-shell guns: 'start' (open up) -> 'shell' (one per cycle) -> 'end' (close up)
    this.reloadQueued = false; // a reload press during a burst waits for its last dart
    this.def = def as WeaponStateDefinition; // entry from config/weapons.ts
    this.stats = stats; // player stats (reserveMultiplier, reloadSpeed)
    this.magazine = this.def.magazineSize;
    this.reserve = this.reserveCap;
    this.unloaded = 0; // rounds a smaller magazine sent back to the reserve (setDef): a bigger one takes them back first
    this.peakMagazineSize = this.def.magazineSize; // highest magazine capacity seen: only capacity above this fills free

    this.cooldown = 0; // seconds until the next shot is allowed
    this.fireRequest = 0; // > 0 while a click is waiting to be fired (click buffer)
    this.reloadTimer = 0; // seconds left in the current reload (0 = not reloading)
    this.reloadDuration = 0;
  }

  get isBursting(): boolean {
    return this.burstRemaining > 0;
  }

  get isCharging(): boolean {
    return this.chargeTimer > 0;
  }

  // 0..1 progress toward a full charge (0 when not charging).
  get chargeProgress(): number {
    if (!this.isCharging || !this.def.charge) return 0;
    return Math.min(1, this.chargeTimer / this.def.charge.seconds);
  }

  // The gun's stats changed (an upgrade was applied: gunStats.ts resolveGun). Ammo carries over,
  // excess magazine rounds return to reserve; anything mid-way (burst, reload) is dropped.
  // A magazine that was FULL and grows beyond any size it already had fills the new capacity free: you shouldn't have
  // to reload a full gun to use an upgrade you just bought, while swapping between owned attachments never makes ammo.
  setDef(def: WeaponDefinition): void {
    this.cancelFire();
    this.cancelReload();
    const wasFull = this.magazine >= this.def.magazineSize;
    this.def = def as WeaponStateDefinition;
    if (wasFull && def.magazineSize! > this.magazine) {
      const freeGrowth = Math.max(0, def.magazineSize! - this.peakMagazineSize);
      const back = Math.min(def.magazineSize! - this.magazine - freeGrowth, this.unloaded, this.reserve);
      this.reserve -= back;
      this.unloaded -= back;
      this.magazine += freeGrowth + back;
    }
    this.peakMagazineSize = Math.max(this.peakMagazineSize, def.magazineSize!);
    const excess = Math.max(0, this.magazine - def.magazineSize!);
    this.magazine -= excess;
    this.reserve += excess; // Unloaded rounds remain yours, even if the reserve was already full.
    this.unloaded += excess;
  }

  // Lowering the gun abandons both remaining darts and buffered input.
  cancelFire(): void {
    this.burstRemaining = 0;
    this.chargeTimer = 0;
    this.justStartedCharging = false;
    this.fireRequest = 0;
    this.reloadQueued = false;
  }

  get isReloading(): boolean {
    return this.reloadTimer > 0;
  }

  // Shell-by-shell reload (def.shellReload, e.g. the Confetti Cannon): one shell in per cycle, and
  // firing interrupts it as soon as there is a shell in the gun.
  get isShellReload(): boolean {
    return !!this.def.shellReload;
  }

  // 0 at the start of a reload, 1 when done. Null when not reloading. A shell-by-shell reload maps its
  // phases onto windows of the animation (def.shellReload.progress): the "one shell" window repeats
  // for every shell, so the same hand animation plays each time.
  get reloadProgress(): number | null {
    if (!this.isReloading) return null;
    const t = 1 - this.reloadTimer / this.reloadDuration;
    if (!this.isShellReload) return t;
    const [a, b] = this.def.shellReload!.progress![this.reloadPhase!];
    return a + (b - a) * t;
  }

  get reserveCap(): number {
    return Math.round(this.def.startingReserve * (this.stats.reserveMultiplier ?? 1));
  }

  // Magazine full and the reserve at least what a refill would give it (nothing an ammo buy would add).
  get isFull(): boolean {
    return this.magazine === this.def.magazineSize && this.reserve >= this.refillReserve;
  }

  // Ammo buy: magazine and reserve back to full. Any reload in progress is finished off.
  // `def.refillFraction` (the wonder weapon): a refill fills the magazine but only this share of the reserve (default: all of it).
  get refillReserve(): number {
    return Math.round(this.reserveCap * (this.def.refillFraction ?? 1));
  }

  refill(): void {
    this.cancelFire();
    this.magazine = this.def.magazineSize;
    this.reserve = Math.max(Number.isFinite(this.reserve) ? this.reserve : 0, this.refillReserve);
    this.reloadTimer = 0;
    this.reloadPhase = null;
    resetFuel(this.fuel);
  }

  // Build-A-Blaster: a gun comes back from the Naming Booth loaded. The reserve is untouched.
  loadMagazine(): void {
    this.cancelFire();
    this.reloadTimer = 0;
    this.reloadPhase = null;
    this.magazine = this.def.magazineSize;
    resetFuel(this.fuel);
  }

  // Stockroom Delivery: reserve ammo, with a small ready-magazine top-up.
  // Never bypass a running reload or the Cannon's individual shell loading.
  restock(magazineFraction = 0): void {
    this.reserve = Math.max(Number.isFinite(this.reserve) ? this.reserve : 0, this.refillReserve);
    if (!this.isReloading && !this.isShellReload) {
      this.magazine = Math.max(this.magazine, Math.ceil(this.def.magazineSize * magazineFraction));
    }
  }

  get canReload(): boolean {
    return !this.def.fuel && !this.isBursting && !this.isCharging && !this.isReloading && this.magazine < this.def.magazineSize && this.reserve > 0;
  }

  startReload(): void {
    if (this.isBursting) {
      this.reloadQueued = true;
      return;
    }
    this.chargeTimer = 0;
    this.reloadQueued = false;
    if (!this.canReload) return;
    if (this.isShellReload) {
      this.reloadPhase = 'start';
      this.reloadDuration = this.def.shellReload!.startSeconds / this.stats.reloadSpeed;
    } else {
      this.reloadDuration = this.def.reloadTime / this.stats.reloadSpeed;
    }
    this.reloadTimer = this.reloadDuration;
  }

  // Abandon a reload in progress (no ammo is lost; shells already loaded stay loaded).
  cancelReload(): void {
    this.reloadQueued = false;
    this.reloadTimer = 0;
    this.reloadPhase = null;
  }

  // Full ammo and no timers, for a new run.
  reset(): void {
    this.cancelFire();
    this.magazine = this.def.magazineSize;
    this.reserve = this.reserveCap;
    this.unloaded = 0;
    this.peakMagazineSize = this.def.magazineSize;
    this.cooldown = 0;
    this.fireRequest = 0;
    this.reloadTimer = 0;
    this.reloadPhase = null;
    resetFuel(this.fuel);
  }

  // A shell-by-shell reload's current phase ran out: put the shell in (after a 'shell' phase), then start
  // the next shell, or close the gun up when it's full / out of reserve. (The leftover fraction of a tick
  // carries over, so the timing doesn't drift.)
  advanceShellReload(): void {
    const sr = this.def.shellReload!;
    const begin = (phase: ReloadPhase, seconds: number): void => {
      this.reloadPhase = phase;
      this.reloadDuration = seconds / this.stats.reloadSpeed;
      this.reloadTimer += this.reloadDuration;
    };
    if (this.reloadPhase === 'end') {
      this.reloadTimer = 0;
      this.reloadPhase = null;
      return;
    }
    if (this.reloadPhase === 'shell') {
      this.magazine += 1;
      this.reserve -= 1;
    }
    if (this.magazine < this.def.magazineSize && this.reserve > 0) begin('shell', sr.shellSeconds);
    else begin('end', sr.endSeconds);
  }

  feedFromReserve(limit: number): number {
    const loaded = Math.min(limit, this.def.magazineSize - this.magazine, this.reserve);
    this.magazine += loaded;
    this.reserve -= loaded;
    return loaded;
  }

  finishReload(): void {
    this.feedFromReserve(this.def.magazineSize);
    this.reloadTimer = 0;
  }

  /**
   * Advance one tick. `triggerPressed` / `reloadPressed` are one-shot presses; `triggerHeld` is the
   * trigger being held down (a full-auto gun keeps firing while it is).
   * A burst press starts def.burst.count darts; fireInterval is the pause after its LAST dart.
   * Reload presses during a burst queue until it finishes. Blocking drops the burst and queue.
   * `blocked` (e.g. mid box-cutter swing): nothing fires, and a click queued just before is dropped.
   * `reloadPaused`: a reload in progress holds where it is (and carries on afterwards).
   * Returns 'fire' if a shot goes off this tick, 'empty' on a dry click, else null.
   */
  update(dt: number, { triggerPressed, triggerHeld = false, reloadPressed, blocked = false, reloadPaused = false }: WeaponUpdateInput): WeaponUpdateResult {
    // The cooldown may dip just below zero on the tick it runs out. If a click is waiting, that
    // leftover fraction of a tick counts toward the next shot, so the real fire rate matches
    // fireInterval instead of rounding up to whole ticks (0.12s, not 0.133s at 60Hz). A gun that
    // was already ready stays at exactly zero, so waiting never banks up a faster next shot.
    this.cooldown = this.cooldown > 0 ? this.cooldown - dt : 0;
    this.fireRequest = Math.max(0, this.fireRequest - dt);
    this.justStartedCharging = false;

    if (this.isReloading && !reloadPaused) {
      // (`reloadPaused`: hands busy for a moment, e.g. vaulting: the reload waits, then carries on.)
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        if (this.isShellReload) this.advanceShellReload();
        else this.finishReload();
      }
    }

    if (this.def.fuel) return this.updateFuel(dt, { triggerPressed, triggerHeld, blocked });

    if (blocked) {
      this.cancelFire();
      return null;
    }

    if (reloadPressed || (this.reloadQueued && !this.isBursting)) this.startReload();

    if (this.def.fireMode === 'charge') {
      if (this.isCharging) {
        if (this.isReloading) {
          this.chargeTimer = 0;
          return null;
        }
        if (triggerHeld) {
          this.chargeTimer += dt;
          if (this.chargeTimer >= this.def.charge!.seconds - 1e-9) { // (27 ticks of 1/60 add up a hair under 0.45)
            return this.fireChargedShot(1);
          }
          return null;
        }
        // Let go before the scan completed: it is cancelled. Nothing fires and no ammo is spent (every shot is a full shot).
        this.chargeTimer = 0;
        return null;
      }
      const wantsCharge = triggerPressed || (triggerHeld && this.magazine > 0);
      this.fireRequest = wantsCharge ? this.def.fireBuffer : 0;
      if (triggerHeld && !triggerPressed && this.magazine === 0) this.startReload();
    } else if (this.def.fireMode === 'auto') {
      // Full auto: fires whenever the cooldown allows while the trigger is held (a fresh press
      // counts too). An empty gun only dry-clicks on a fresh press, not every tick.
      const wantsShot = triggerPressed || (triggerHeld && this.magazine > 0);
      this.fireRequest = wantsShot ? this.def.fireBuffer : 0;
      // Ran dry while still holding the trigger: reload by itself (COD).
      if (triggerHeld && !triggerPressed && this.magazine === 0) this.startReload();
    } else if (triggerPressed) {
      this.fireRequest = this.def.fireBuffer;
    }

    if (this.isBursting) {
      if (this.cooldown > 0) return null;
      return this.fireBurstDart();
    }

    if (this.fireRequest <= 0 || this.cooldown > 0) return null;
    if (this.isReloading) {
      // Normal guns wait for the reload. A shell-by-shell gun can fire mid-reload once it has a shell in it.
      if (!(this.isShellReload && this.magazine > 0)) return null;
      this.cancelReload();
    }
    this.fireRequest = 0;

    if (this.magazine <= 0) {
      this.startReload(); // clicking on empty reloads automatically
      this.cooldown = 0;
      return 'empty';
    }

    if (this.def.fireMode === 'charge') {
      if (!triggerHeld) return null; // (a tap that was let go before its turn came: no scan, no shot)
      this.chargeTimer = dt;
      this.justStartedCharging = true;
      if (this.chargeTimer >= this.def.charge!.seconds - 1e-9) { // (27 ticks of 1/60 add up a hair under 0.45)
        return this.fireChargedShot(1);
      }
      return null;
    }

    if (this.def.fireMode === 'burst') {
      this.burstRemaining = this.def.burst!.count;
      return this.fireBurstDart();
    }

    this.magazine -= 1;
    this.cooldown += this.def.fireInterval; // carries the leftover (cooldown is <= 0 here)
    return 'fire';
  }

  /**
   * A gun with a tank (def.fuel, see fuel.ts): holding the trigger fires a pulse every fireInterval, each one costs a unit of fuel, and the tank
   * refills by itself once you let go. Running it dry locks the trigger until it holds def.fuel.restartAt again. There is no reload.
   * Returns 'fire' on a pulse, 'empty' on a click while dry or locked, else null.
   */
  updateFuel(dt: number, { triggerPressed, triggerHeld, blocked }: WeaponFuelUpdateInput): WeaponUpdateResult {
    let result: WeaponUpdateResult = null;
    if (blocked) {
      this.cancelFire();
    } else if (triggerPressed || triggerHeld) {
      if (this.magazine > 0 && !this.fuel.locked) {
        if (this.cooldown <= 0) {
          this.magazine -= 1;
          this.cooldown += this.def.fireInterval; // carries the leftover (cooldown is <= 0 here)
          result = 'fire';
        }
      } else if (triggerPressed) {
        result = 'empty'; // (only a fresh press clicks: holding a dry trigger is quiet)
      }
    }
    this.magazine += tickFuel(this.fuel, this.def.fuel!, dt, { fired: result === 'fire', level: this.magazine, capacity: this.def.magazineSize });
    return result;
  }

  fireChargedShot(ratio: number): 'fire' {
    this.lastChargeRatio = Math.max(0, Math.min(1, ratio));
    this.chargeTimer = 0;
    this.magazine -= 1;
    this.cooldown = Math.min(0, this.cooldown) + this.def.fireInterval;
    return 'fire';
  }

  fireBurstDart(): 'fire' {
    this.magazine -= 1;
    this.burstRemaining -= 1;
    if (this.magazine === 0) this.burstRemaining = 0; // stop cleanly, no automatic dry clicks
    this.cooldown += this.isBursting ? this.def.burst!.interval : this.def.fireInterval;
    return 'fire';
  }
}
