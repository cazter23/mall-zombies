// =============================================================================
// STUFFINGS AND HEARTS: what a finished Build-A-Blaster gun does (built by game/features/workshop.js).
// A build pairs a Stuffing (WHAT happens) with a Heart (WHEN it happens), and the two never know about each other, so any
// pair works: a new one of either = one entry in config/workshop.ts + one function in STUFFINGS or HEARTS below.
//   Hearts read 'shot', 'reload' and 'kill' events. Each Heart lists the events it wants; it returns { target } or { point } when it fires, or null.
//   Stuffings get that spot plus `power` (the build's quality x the Heart's strength) and `gunSecond` (workshop damage scale:
//   one second of this gun's fire, weapons/gunStats.ts gunPower).
// A stuffing's damage goes through zombie.takeHit with source 'build', so a kill pays once on the 'kill' event like any other.
// Nothing here emits 'shot', and Every 10th only counts kills with source 'gun', which is why a stuffing's kills can't set a Heart off again.
// =============================================================================

import * as THREE from 'three';
import { workshopHearts, workshopReach, workshopStuffings, isStuffingId, stuffingLook, buildOf, qualityById } from '../../config/workshop.ts';
import type {
  WorkshopBuildConfig,
  WorkshopQualityConfig,
  WorkshopStuffingId,
  WorkshopStuffingPopConfig,
} from '../../config/workshop.ts';
import { castShot } from '../../weapons/hitscan.ts';
import { gunPower } from '../../weapons/gunStats.ts';
import type { GunPowerStats } from '../../weapons/gunStats.ts';
import type { PlayerGun } from '../../weapons/playerGun.ts';
import type { Zombie } from '../../zombies/zombie.ts';
import type { ColliderList } from '../../world/collision.ts';
import type {
  EventBus,
  GunBlastEvent,
  KillEvent,
  ProjectileImpactEvent,
  ReloadEvent,
  ShotEvent,
  ZombieLike,
} from '../events.ts';
import type { ShotHit } from '../events.ts';

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const { chestHeight: CHEST_HEIGHT, missOffset: MISS_OFFSET, floorSearch: FLOOR_SEARCH } = workshopReach;

interface BuildSound {
  play(name: string): unknown;
}

interface BuildEffects {
  confetti(position: THREE.Vector3, normal: THREE.Vector3, config: WorkshopStuffingPopConfig): void;
  tracer(from: THREE.Vector3, to: THREE.Vector3, color: number, options: { width: number; seconds: number; flicker: number }): void;
  flash(point: THREE.Vector3, color: number, options: { size: number; seconds: number; opacity?: number }): void;
}

export interface WorkshopBuildEffectsContext {
  events: EventBus;
  gun: PlayerGun;
  player: { position: THREE.Vector3 };
  zombies: { readonly zombies: readonly Zombie[] };
  colliders: ColliderList;
  effects: BuildEffects;
  stats: GunPowerStats;
  state: { over: boolean };
  sound?: BuildSound | null;
  scene: THREE.Object3D;
}

interface StuffingArgs {
  spot: THREE.Vector3;
  target: Zombie | null;
  power: number;
  gunSecond: number;
  weaponId: string;
}

type StuffingHandler = (args: StuffingArgs) => Set<Zombie>;

interface BuildTrigger {
  target?: Zombie | null;
  point?: THREE.Vector3 | null;
  burst?: boolean;
}

interface HeartHandler {
  shot?(shot: ShotEvent): BuildTrigger | null;
  impact?(impact: ProjectileImpactEvent): BuildTrigger | null;
  reload?(reload: ReloadEvent): BuildTrigger | null;
  blast?(blast: GunBlastEvent): BuildTrigger | null;
  kill?(kill: KillEvent, weaponId: string): BuildTrigger | null;
}

const asZombie = (target: ZombieLike): Zombie => target as Zombie;
const requireQuality = (id: string): WorkshopQualityConfig => {
  const quality = qualityById(id);
  if (!quality) throw new Error(`workshop: unknown build quality "${id}"`);
  return quality;
};

export function createBuildEffects({ events, gun, player, zombies, colliders, effects, stats, state, sound, scene }: WorkshopBuildEffectsContext): {
  update(dt: number): void;
  reset(): void;
} {
  const heartCooldowns = new Map<string, number>(); // weapon id -> seconds until its Heart can fire again
  let firing: string | null = null; // the weapon id whose stuffing is going off right now (its instant kills belong to that gun)
  const killCounts = new Map<string, number>(); // weapon id -> kills for Every 10th
  let emberTimer = 0;
  let sparkleTimer = 0;
  let bubbleTimer = 0;
  const chest = (zombie: { position: THREE.Vector3 }): THREE.Vector3 => from.copy(zombie.position).setY(zombie.position.y + CHEST_HEIGHT);
  const from = new THREE.Vector3(), to = new THREE.Vector3(), direction = new THREE.Vector3();
  const arcFrom = new THREE.Vector3(), arcTo = new THREE.Vector3();

  const canBeHit = (z: Zombie): boolean => z.isAlive && z.state !== 'spawning';
  const clearLine = (a: THREE.Vector3, b: THREE.Vector3): boolean => {
    from.copy(a).setY(a.y + CHEST_HEIGHT);
    to.copy(b).setY(b.y + CHEST_HEIGHT);
    direction.subVectors(to, from);
    const distance = direction.length();
    return distance < 1e-3 || !castShot(from, direction.normalize(), distance, colliders, []).worldHit;
  };

  /** Living zombies within `radius` of a spot on the floor, in plain sight of it, nearest first. */
  function nearby(spot: THREE.Vector3, radius: number, skip: ReadonlySet<Zombie> = new Set()): Zombie[] {
    return zombies.zombies
      .filter((z) => canBeHit(z) && !skip.has(z) && Math.abs(z.position.y - spot.y) < 2 && Math.hypot(z.position.x - spot.x, z.position.z - spot.z) <= radius
        && clearLine(spot, z.position))
      .sort((a, b) => a.position.distanceToSquared(spot) - b.position.distanceToSquared(spot));
  }

  // Popcorn Butter's puddles: a small fixed pool of flat discs, so a proc allocates nothing.
  const { puddle: puddleConfig } = workshopStuffings.popcornButter;
  const puddleGeometry = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
  const puddleMaterial = new THREE.MeshBasicMaterial({ color: workshopStuffings.popcornButter.color, transparent: true, opacity: puddleConfig.opacity, depthWrite: false });
  const puddles = Array.from({ length: puddleConfig.maxPuddles }, () => {
    const mesh = new THREE.Mesh(puddleGeometry, puddleMaterial);
    mesh.name = 'butterPuddle';
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, radius: 0, remaining: 0 };
  });
  const floorUnder = (spot: THREE.Vector3): number | null => {
    from.copy(spot).setY(spot.y + CHEST_HEIGHT);
    const ray = castShot(from, DOWN, FLOOR_SEARCH, colliders, []);
    return ray.worldHit ? ray.end.y : null;
  };
  function placePuddle(spot: THREE.Vector3, radius: number, seconds: number): void {
    const y = floorUnder(spot);
    if (y === null) return;
    const puddle = puddles.reduce((oldest, p) => (p.remaining < oldest.remaining ? p : oldest)); // the oldest gives way
    puddle.radius = radius;
    puddle.remaining = seconds;
    puddle.mesh.position.set(spot.x, y + puddleConfig.lift, spot.z);
    puddle.mesh.scale.setScalar(radius);
    puddle.mesh.visible = true;
  }
  const bubbleSpot = new THREE.Vector3();
  function updatePuddles(dt: number): void {
    bubbleTimer -= dt;
    for (const puddle of puddles) {
      if (puddle.remaining <= 0) continue;
      puddle.remaining -= dt;
      if (puddle.remaining <= 0) {
        puddle.mesh.visible = false;
        continue;
      }
      const { position } = puddle.mesh;
      for (const zombie of zombies.zombies) {
        if (canBeHit(zombie) && Math.abs(zombie.position.y - position.y) < 1
          && Math.hypot(zombie.position.x - position.x, zombie.position.z - position.z) <= puddle.radius) {
          zombie.applySlow(puddleConfig.slowSeconds, puddleConfig.slowFraction, 'butter');
          zombie.applySlip(puddleConfig.slipSeconds, puddleConfig.slipDrag); // (refused while it's down or just got up)
        }
      }
      // Bubbles pop on the butter, so the puddle looks alive.
      if (bubbleTimer <= 0) effects.confetti(bubbleSpot.set(position.x + (Math.random() - .5) * puddle.radius * 1.4, position.y + .04, position.z + (Math.random() - .5) * puddle.radius * 1.4), UP, stuffingLook.bubble);
    }
    if (bubbleTimer <= 0) bubbleTimer = puddleConfig.bubbleSeconds;
  }

  // Everything round the hit slows down.
  const smoothie: StuffingHandler = ({ spot, target, power }) => {
    const { slow, vulnerable } = workshopStuffings.smoothie;
    const seconds = slow.seconds * power;
    const hit = new Set(nearby(spot, slow.radius * Math.sqrt(power)));
    if (target && canBeHit(target)) hit.add(target);
    for (const zombie of hit) {
      zombie.applySlow(seconds, slow.fraction, 'smoothie');
      zombie.applyVulnerable(seconds, vulnerable.multiplier); // (slowed zombies take more from everything)
    }
    return hit;
  };

  // The target burns, and anything right next to it catches.
  const fryerOil: StuffingHandler = ({ spot, target, power, gunSecond, weaponId }) => {
    const { burn } = workshopStuffings.fryerOil;
    const hit = new Set(nearby(spot, burn.radius));
    if (target && canBeHit(target)) hit.add(target);
    for (const zombie of hit) zombie.applyBurn(gunSecond * burn.gunSeconds * power, burn.seconds, burn.tickSeconds, weaponId);
    return hit;
  };

  // An arc jumps from zombie to zombie, weaker each time.
  const neonTube: StuffingHandler = ({ spot, target, power, gunSecond, weaponId }) => {
    const { chain } = workshopStuffings.neonTube;
    const jumps = Math.min(chain.maxJumps, Math.round(chain.jumps * power));
    const hit = new Set<Zombie>(target ? [target] : []);
    let at = target ? target.position : spot, damage = gunSecond * chain.gunSeconds * power;
    for (let i = 0; i < jumps; i++) {
      const next = nearby(at, chain.range, hit)[0];
      if (!next) break;
      hit.add(next);
      effects.tracer(arcFrom.copy(at).setY(at.y + CHEST_HEIGHT), arcTo.copy(next.position).setY(next.position.y + CHEST_HEIGHT), workshopStuffings.neonTube.color, { width: chain.width, seconds: chain.seconds, flicker: 24 });
      effects.flash(arcTo, workshopStuffings.neonTube.color, { size: .5, seconds: chain.seconds });
      next.takeHit({ damage: Math.min(damage, next.maxHealth * chain.maxFraction), part: 'body', source: 'build', weaponId });
      damage *= chain.falloff;
      at = next.position;
    }
    return hit;
  };

  const popcornButter: StuffingHandler = ({ spot, target, power }) => {
    placePuddle(spot, puddleConfig.radius * Math.sqrt(power), puddleConfig.seconds * power);
    return new Set(target && canBeHit(target) ? [target] : []);
  };

  // Chilled zombies shatter; anything else nearby is chilled, so a second proc finishes what the first began.
  const antifreeze: StuffingHandler = ({ spot, target, power, gunSecond, weaponId }) => {
    const { chill, shatter } = workshopStuffings.antifreeze;
    const hit = new Set(nearby(spot, chill.radius * Math.sqrt(power)));
    if (target && canBeHit(target)) hit.add(target);
    // Decide first, act after: a zombie the shards chill must not then shatter in the same proc.
    const shatterList: Zombie[] = [], chillList: Zombie[] = [];
    for (const zombie of hit) {
      if (zombie.type.boss) chillList.push(zombie);
      else if (zombie.slowTimer > 0 && shatterList.length < shatter.maxTargets) shatterList.push(zombie);
      else if (zombie.slowTimer <= 0) chillList.push(zombie);
    }
    for (const zombie of chillList) zombie.applySlow(chill.seconds * power, chill.fraction, 'antifreeze');
    const spots = shatterList.map((zombie) => zombie.position.clone());
    const shards = new Set(shatterList);
    for (const zombie of shatterList) {
      zombie.clearSlow();
      effects.confetti(chest(zombie), UP, stuffingLook.frost); // the ice bursts apart
      effects.flash(arcFrom.copy(zombie.position).setY(zombie.position.y + CHEST_HEIGHT), workshopStuffings.antifreeze.color,
        { size: stuffingLook.flash.size, seconds: stuffingLook.flash.seconds });
      zombie.takeHit({ damage: gunSecond * shatter.gunSeconds * power, part: 'body', source: 'build', weaponId });
    }
    // The shards hit, and chill, whatever stands round each one that shattered.
    const splashed = new Set<Zombie>();
    for (const spot of spots) {
      for (const other of nearby(spot, shatter.splashRadius, shards)) {
        if (splashed.has(other)) continue;
        splashed.add(other);
        other.applySlow(chill.seconds * power, chill.fraction, 'antifreeze');
        other.takeHit({ damage: gunSecond * shatter.splashGunSeconds * power, part: 'body', source: 'build', weaponId });
      }
    }
    for (const zombie of splashed) hit.add(zombie);
    return hit;
  };

  // The zombies round the hit forget you and turn on each other (zombies/confusion.ts).
  const glitter: StuffingHandler = ({ spot, target, power, gunSecond, weaponId }) => {
    const { confuse } = workshopStuffings.glitter;
    const hit = new Set<Zombie>(target && canBeHit(target) ? [target] : []);
    for (const zombie of nearby(spot, confuse.radius * Math.sqrt(power))) if (hit.size < confuse.maxTargets) hit.add(zombie);
    const seconds = Math.min(confuse.maxSeconds, confuse.seconds * power);
    for (const zombie of hit) if (!zombie.applyConfusion(seconds, gunSecond * confuse.gunSeconds * power, weaponId)) hit.delete(zombie);
    return hit;
  };

  const STUFFINGS: Record<WorkshopStuffingId, StuffingHandler> = {
    smoothie, fryerOil, neonTube, popcornButter, antifreeze, glitter,
  };

  const firstHeadHit = (shot: ShotEvent): { target: Zombie } | undefined => {
    const hit = shot.hits?.find((h) => h.part === 'head' && h.target.type);
    return hit ? { target: asZombie(hit.target) } : undefined;
  };
  const firstZombieHit = (shot: ShotEvent): { target: Zombie } | undefined => {
    const hit: ShotHit | undefined = shot.hits?.find((h) => h.target.type);
    return hit ? { target: asZombie(hit.target) } : undefined;
  };
  const HEARTS: Record<string, HeartHandler> = {
    headshot: { shot(shot) {
      if (shot.projectile) return null; // (projectile guns wait for actual impact: 'projectileImpact')
      const hit = firstHeadHit(shot);
      return hit ? { target: hit.target } : null;
    }, impact(impact) {
      return impact.target && impact.part === 'head' && impact.target.type ? { target: asZombie(impact.target) } : null;
    } },
    // The last round fires it whether or not it hits anything: at a miss, it goes off where the round landed.
    // A blast gun's round is its BURST ('gunBlast'); a projectile gun's round waits for its first impact or end ('projectileImpact').
    lastRound: { shot(shot) {
      if (shot.magazineLeft !== 0 || shot.blast || shot.projectile) return null;
      const hit = firstZombieHit(shot);
      // (Stepped off the surface it hit, so the wall itself doesn't block the splash.)
      return hit ? { target: hit.target } : { point: (shot.end ?? new THREE.Vector3()).clone().addScaledVector(shot.endNormal ?? new THREE.Vector3(), MISS_OFFSET) };
    }, impact(impact) {
      if (impact.magazineLeft !== 0 || !impact.first) return null;
      return impact.target?.type
        ? { target: asZombie(impact.target) }
        : { point: impact.point.clone().addScaledVector(impact.normal, MISS_OFFSET) };
    }, blast({ magazineLeft, hits, position }) {
      if (magazineLeft !== 0) return null;
      const hit = hits.find((h) => h.target.type);
      return hit ? { target: asZombie(hit.target) } : { point: position.clone() }; // (where it burst: bursts are already off the surface)
    } },
    // A blast around you, wherever you are.
    // (Only with a zombie close: it's the panic button, so a reload in a quiet moment saves its cooldown.)
    reload: { reload: () => {
      const nearRange = workshopHearts.reload.nearRange;
      if (nearRange === undefined) return null;
      const p = player.position;
      const close = zombies.zombies.some((z) => canBeHit(z) && Math.abs(z.position.y - p.y) < 2 && Math.hypot(z.position.x - p.x, z.position.z - p.z) <= nearRange);
      return close ? { point: player.position.clone().setY(player.position.y + CHEST_HEIGHT), burst: true } : null;
    } },
    // Counts the kills this gun makes. It fires at the tenth corpse, which is why the stuffing has to cope with a dead target.
    everyTenth: { kill({ zombie }, weaponId) {
      const count = (killCounts.get(weaponId) ?? 0) + 1;
      killCounts.set(weaponId, count);
      const everyKills = workshopHearts.everyTenth.everyKills;
      if (everyKills === undefined) return null;
      return count % everyKills === 0 ? { target: asZombie(zombie) } : null;
    } },
  };

  /** Fire a build's stuffing at a Heart's trigger: { target } a zombie, or { point } a spot in the air (a miss, a blast round you). */
  function fire(build: WorkshopBuildConfig, weaponId: string, { target = null, point = null, burst = false }: BuildTrigger): void {
    const heart = workshopHearts[build.heart];
    if (!heart || !isStuffingId(build.stuffing)) throw new Error(`workshop: unknown build "${build.heart}" / "${build.stuffing}"`);
    const stuffing = workshopStuffings[build.stuffing];
    let spot: THREE.Vector3;
    if (target) spot = target.position.clone();
    else if (point) spot = point.clone().setY(point.y - CHEST_HEIGHT);
    else throw new Error('workshop: a build trigger needs a target or a point');
    const power = requireQuality(build.quality).power * heart.strength;
    const def = gun.defOf(weaponId);
    if (!def) throw new Error(`workshop: no carried gun "${weaponId}"`);
    const gunSecond = gunPower(def, stats);
    firing = weaponId;
    const hit = STUFFINGS[build.stuffing]({ spot, target, power, gunSecond, weaponId });
    firing = null;
    for (const zombie of hit) {
      zombie.stuffedBy = weaponId; // (legacy confirmed-kill credit for the named gun's receipt)
      effects.confetti(chest(zombie), UP, stuffing.pop);
    }
    if (burst) effects.confetti(chest({ position: spot }), UP, stuffing.pop);
    // A burst of light where it goes off, in the stuffing's colour (bigger for a stronger build), so a proc reads even in a crowd.
    const { flash } = stuffingLook;
    effects.flash(arcTo.copy(spot).setY(spot.y + CHEST_HEIGHT), stuffing.color, { size: flash.size * Math.min(1.6, Math.sqrt(power)), seconds: flash.seconds, opacity: flash.opacity });
    sound?.play(stuffing.sound);
    events.emit('buildFired', { stuffing: build.stuffing, heart: build.heart, weaponId, hit: [...hit] });
  }

  // One gun's Heart and cooldown never touch another's: both guns can carry a build.
  function offer(weaponId: string | null | undefined, triggerOf: (handler: HeartHandler) => BuildTrigger | null): void {
    if (state.over || !weaponId) return;
    const build = buildOf(gun.modsFor(weaponId));
    const handler = build ? HEARTS[build.heart] : undefined;
    const trigger = handler ? triggerOf(handler) : null; // (asked first: Every 10th has to count every kill)
    if (!build || !trigger || (heartCooldowns.get(weaponId) ?? 0) > 0) return;
    const heart = workshopHearts[build.heart];
    if (!heart) return;
    heartCooldowns.set(weaponId, heart.cooldownSeconds * (requireQuality(build.quality).heartCooldown ?? 1));
    fire(build, weaponId, trigger);
  }
  events.on('shot', (shot) => offer(shot.weaponId, (h) => h.shot?.(shot) ?? null));
  events.on('projectileImpact', (impact) => offer(impact.weaponId, (h) => h.impact?.(impact) ?? null));
  events.on('reload', (reload) => offer(reload.weaponId, (h) => h.reload?.(reload) ?? null));
  events.on('gunBlast', (blast) => offer(blast.weaponId, (h) => h.blast?.(blast) ?? null));
  // A named gun's record: its own kills and its stuffing's, for the receipt. Nothing counts once you're dead.
  // (The gun that made the kill, kill.weaponId: a ball, rocket or balloon can land after you have switched guns.)
  function confirmKill({ zombie, source, weaponId: killer }: KillEvent): void {
    const weaponId = source === 'gun' ? killer ?? gun.def.id : source === 'build' ? firing ?? asZombie(zombie).stuffedBy : null;
    const build = !state.over && weaponId ? buildOf(gun.modsFor(weaponId)) : null;
    if (build) build.confirmed = (build.confirmed ?? 0) + 1;
  }
  events.on('kill', (kill) => {
    if (kill.zombie.noRewards) return;
    confirmKill(kill);
    if (kill.source === 'gun') {
      const weaponId = kill.weaponId ?? gun.def.id;
      offer(weaponId, (h) => h.kill?.(kill, weaponId) ?? null);
    }
  });

  return {
    update(dt) {
      for (const [id, seconds] of heartCooldowns) heartCooldowns.set(id, Math.max(0, seconds - dt));
      updatePuddles(dt);
      const { burn } = workshopStuffings.fryerOil;
      const { sparkle, sparkleSeconds } = workshopStuffings.glitter.confuse;
      sparkleTimer -= dt;
      if (sparkleTimer <= 0) {
        sparkleTimer = sparkleSeconds;
        for (const zombie of zombies.zombies) {
          if (zombie.isAlive && zombie.confusion) effects.confetti(chest(zombie), UP, sparkle);
        }
      }
      emberTimer -= dt;
      if (emberTimer > 0) return;
      emberTimer = Math.min(burn.emberSeconds, stuffingLook.statusSeconds);
      for (const zombie of zombies.zombies) {
        if (!zombie.isAlive) continue;
        if (zombie.burn) {
          effects.confetti(chest(zombie), UP, stuffingLook.flame); // flames lick up the burning zombie
          effects.confetti(chest(zombie), UP, burn.ember);
        }
        if (zombie.confusion) effects.confetti(chest(zombie), UP, stuffingLook.hearts); // hearts float up off a confused one
        if (zombie.slowTimer > 0 && zombie.slowKind === 'smoothie') effects.confetti(chest(zombie), DOWN, stuffingLook.drip); // goo drips
      }
    },
    reset() {
      heartCooldowns.clear();
      killCounts.clear();
      emberTimer = 0;
      sparkleTimer = 0;
      bubbleTimer = 0;
      for (const puddle of puddles) {
        puddle.remaining = 0;
        puddle.mesh.visible = false;
      }
    },
  };
}
