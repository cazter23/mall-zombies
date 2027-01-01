// =============================================================================
// SKYLAR SPARKLE (Content Creator)
// "Kill the Feed" — aerial tracking & gaze discipline boss:
//  - Hovering Ring-Light Camera Drones: launches 1-2 aerial drones that orbit
//    above her, projecting magenta spotlight cones onto her, pumping her
//    Follower bar, and stream-shielding body shots (0.65x, skipped during
//    phaseShiftTimer > 0). Registered in zombie.hitboxes so any gun can shoot
//    them out of the sky -> "Feed Drop" (10% HP chunk on Skylar, wipes follower
//    progress, brief "Signal Lost" stagger where she frantically taps her phone).
//  - True Gaze-Dodge Camera Flash: big expanding white-pink shutter-iris 3D
//    telegraph + camera-shutter whine. Countered strictly by looking away or
//    ducking behind cover (not bullet-interrupted) — dodging denies her a
//    mini fan burst; getting caught looking triggers the flash + mini fan burst.
//  - Vertical Upper Ring <-> Court repositioning (filmingSpots.ts) with bright
//    vaporwave movement trail; tone-only bossBarState (notice: '').
// =============================================================================

import * as THREE from 'three';
import { feel } from '../../config/feel.ts';
import { moveAndCollide } from '../../world/collision.ts';
import { maxAliveForRound } from '../../config/economy.ts';
import type { InfluencerBossConfig } from '../../config/bosses.ts';
import type { BossBehavior, BossBehaviorOptions } from '../../game/bossDirector.ts';
import { chooseFilmingSpot } from './filmingSpots.ts';
import { createBossEnrage } from './enrage.ts';
import {
  createDroneRingTexture,
  createShutterIrisTexture,
  createVaporTrailTexture,
} from './influencerArt.js';
import type { Zombie, ZombieHitbox } from '../zombie.ts';
import type { NavigationPoint3 } from '../navigation.ts';
import type { ZombieManagerPlayer } from '../zombieManager.ts';

interface InfluencerNavigation {
  rampAt(x: number, y: number, z: number): unknown;
  reachablePoints(y: number): NavigationPoint3[];
  pathTo(from: NavigationPoint3, to: NavigationPoint3): NavigationPoint3[] | null;
  clearLine(x0: number, z0: number, x1: number, z1: number, y?: number): boolean;
  isWalkableAt(x: number, z: number, y?: number): boolean;
  distanceToTarget(x: number, z: number, y?: number): number;
}

interface InfluencerPlayer extends ZombieManagerPlayer {
  eyeHeight: number;
  getAim(origin: THREE.Vector3, direction: THREE.Vector3): void;
}

interface InfluencerZombie extends Zombie {
  type: InfluencerBossConfig;
  enraged: boolean;
  bossFlinchScale: number | null;
  followers: number;
  phoneFlashWindup: number | null;
  influencerSignalLost: boolean;
  influencerExposed: boolean;
  influencerPoseState: string | null;
  activeDroneCount: number;
  lastFlashDodged: boolean | null;
  filmingSpot: THREE.Vector3 | null;
}

interface DroneHitbox extends ZombieHitbox {
  kind: 'drone';
  droneId: number;
}

interface Drone {
  id: number;
  angle: number;
  phase: number;
  hp: number;
  maxHp: number;
  position: THREE.Vector3;
  group: THREE.Group;
  rotors: THREE.Mesh[];
  cone: THREE.Mesh;
  hitbox: DroneHitbox;
}

interface TrailSegment {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

/** The behaviour handle returned by createInfluencerBehavior. */
export interface InfluencerBehavior extends BossBehavior {
  readonly spot: THREE.Vector3 | null;
  readonly drones: Drone[];
  readonly signalLostLeft: number;
  readonly trailCount: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _quat = new THREE.Quaternion();

const DEFAULT_DRONES = {
  maxActive: 1,
  maxActiveEnraged: 2,
  initialDelaySeconds: 1.5,
  respawnSeconds: 8.5,
  healthFraction: 0.03,
  orbitRadius: 2.75,
  orbitHeight: 2.85,
  orbitSpeed: 1.15,
  bobAmplitude: 0.24,
  bobSpeed: 2.6,
  hitboxHalfExtent: 0.42,
  followerPerSecond: 5.0,
  bodyDamageMultiplier: 0.65,
  feedDropChunkFraction: 0.10,
  staggerSeconds: 2.4,
  exposedDamageMultiplier: 1.45,
  spotlightColor: 0xff4fd8,
  rimColor: 0x6ef7ff,
  burstColors: [0xff4fd8, 0x6ef7ff, 0xffe66d, 0xffffff],
};

const DEFAULT_TRAIL = {
  intervalSeconds: 0.12,
  lifeSeconds: 1.1,
  maxSegments: 18,
  minSpeed: 0.6,
};

export function createInfluencerBehavior(options: BossBehaviorOptions): InfluencerBehavior {
  const { scene, zombies, rounds, colliders, events, effects, sound, soundStage = null, onPhase, getRules = null, coord } = options;
  const zombie = options.zombie as InfluencerZombie;
  const player = options.player as InfluencerPlayer;
  const { filming: cfg, followers, fans, flash } = zombie.type;
  const droneCfg = { ...DEFAULT_DRONES, ...(zombie.type.drones ?? {}) };
  const trailCfg = { ...DEFAULT_TRAIL, ...(zombie.type.trail ?? {}) };
  const enrage = createBossEnrage({ zombie, effects, sound, onPhase, getRules });
  const nav = zombies.nav as InfluencerNavigation;
  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();

  function playCue(name: string, position: THREE.Vector3 | null = null): void {
    if (!name) return;
    if (soundStage) {
      soundStage.play(name, position
        ? { position, def: { profile: 'boss', maxDistance: 46 } }
        : { emitter: zombie, def: { profile: 'boss', maxDistance: 46 } });
    } else {
      sound?.play?.(name);
    }
  }

  let disposed = false;

  // Dynamic FX group (marked dynamic for static batching safety)
  const fxGroup = new THREE.Group();
  fxGroup.name = 'influencerFx';
  fxGroup.userData.dynamic = true;
  scene?.add(fxGroup);

  const droneRoot = new THREE.Group();
  droneRoot.name = 'influencerDrones';
  fxGroup.add(droneRoot);

  const trailRoot = new THREE.Group();
  trailRoot.name = 'influencerVaporTrail';
  fxGroup.add(trailRoot);

  // Shared drone geometries & materials
  const droneRingTex: THREE.Texture | null = createDroneRingTexture();
  const droneBodyGeo = new THREE.BoxGeometry(0.42, 0.22, 0.34);
  const droneRotorGeo = new THREE.BoxGeometry(0.36, 0.025, 0.055);
  const droneRingGeo = new THREE.TorusGeometry(0.24, 0.04, 8, 20);
  const droneFaceGeo = new THREE.PlaneGeometry(0.44, 0.44);
  const droneConeGeo = new THREE.ConeGeometry(0.95, 1, 16, 1, true);
  // Shift cone so apex is at origin and extends along -Y (easy quaternion alignment to target)
  droneConeGeo.translate(0, -0.5, 0);

  const droneBodyMat = new THREE.MeshStandardMaterial({ color: 0x221b30, roughness: 0.35, metalness: 0.55, flatShading: true });
  const droneRotorMat = new THREE.MeshBasicMaterial({ color: droneCfg.rimColor, toneMapped: false });
  const droneRingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: droneCfg.spotlightColor, emissiveIntensity: 1.5, roughness: 0.18,
  });
  const droneFaceMat = new THREE.MeshBasicMaterial({
    color: droneRingTex ? 0xffffff : droneCfg.spotlightColor,
    map: droneRingTex ?? null,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const droneConeMat = new THREE.MeshBasicMaterial({
    color: droneCfg.spotlightColor,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  // Big world-space expanding white-pink Shutter-Iris 3D Telegraph during camera flash windup
  const shutterTex: THREE.Texture | null = createShutterIrisTexture();
  const worldShutterGroup = new THREE.Group();
  worldShutterGroup.name = 'influencerFlashShutter';
  worldShutterGroup.visible = false;
  const shutterDiscGeo = new THREE.PlaneGeometry(1.4, 1.4);
  const shutterRingGeo = new THREE.TorusGeometry(0.68, 0.045, 8, 28);
  const shutterDiscMat = new THREE.MeshBasicMaterial({
    color: shutterTex ? 0xffffff : 0xffb3ee,
    map: shutterTex ?? null,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const shutterRingMat = new THREE.MeshBasicMaterial({
    color: 0xff6ee0,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    toneMapped: false,
  });
  const shutterDisc = new THREE.Mesh(shutterDiscGeo, shutterDiscMat);
  const shutterRing = new THREE.Mesh(shutterRingGeo, shutterRingMat);
  worldShutterGroup.add(shutterDisc, shutterRing);
  fxGroup.add(worldShutterGroup);

  // Vaporwave relocation trail geometry & texture
  const trailTex: THREE.Texture | null = createVaporTrailTexture();
  const trailGeo = new THREE.PlaneGeometry(0.68, 1.15);

  // Encounter state
  let moveIn = 0;
  let spot: THREE.Vector3 | null = null;
  let path: NavigationPoint3[] = [];
  let waypoint = 0;
  let pending = 0;
  let flashIn = 0;
  let windup: number | null = null;
  let gainPause = 0;
  let signalLostLeft = 0;
  let droneSpawnIn = droneCfg.initialDelaySeconds;
  let nextDroneId = 1;
  let fxClock = 0;
  let trailTimer = 0;
  let triggered = new Set<number>();
  const drones: Drone[] = []; // [{ id, angle, phase, hp, maxHp, position, group, rotors, cone, hitbox }]
  const trailSegments: TrailSegment[] = []; // [{ mesh, mat, age, maxAge }]

  zombie.followers = 0;
  zombie.phoneFlashWindup = null;
  zombie.influencerSignalLost = false;
  zombie.influencerExposed = false;
  zombie.influencerPoseState = 'filming';
  zombie.activeDroneCount = 0;
  zombie.lastFlashDodged = null;

  function request(count: number, phase?: string): void {
    pending = Math.min(fans.maxPending, pending + count);
    if (phase) onPhase(phase);
  }

  function setExtraHitboxActive(hb: ZombieHitbox, active: boolean): void {
    const idx = zombie.hitboxes.indexOf(hb);
    if (active && idx < 0) zombie.hitboxes.push(hb);
    else if (!active && idx >= 0) zombie.hitboxes.splice(idx, 1);
  }

  function syncDroneTransform(drone: Drone): void {
    const bob = Math.sin(fxClock * droneCfg.bobSpeed + drone.phase) * droneCfg.bobAmplitude;
    const x = zombie.position.x + Math.cos(drone.angle) * droneCfg.orbitRadius;
    const y = zombie.position.y + droneCfg.orbitHeight + bob;
    const z = zombie.position.z + Math.sin(drone.angle) * droneCfg.orbitRadius;
    drone.position.set(x, y, z);
    drone.group.position.copy(drone.position);
    drone.group.lookAt(player.position.x, player.position.y + (player.eyeHeight ?? 1.6) * 0.85, player.position.z);

    // Aim magenta spotlight cone directly from drone down onto Skylar's torso
    _vecA.set(zombie.position.x, zombie.position.y + 1.05, zombie.position.z);
    _vecB.subVectors(_vecA, drone.position);
    const len = Math.max(0.25, _vecB.length());
    _vecB.divideScalar(len);
    _quat.setFromUnitVectors(DOWN, _vecB);
    drone.cone.position.copy(drone.position);
    drone.cone.quaternion.copy(_quat);
    drone.cone.scale.set(1, len, 1);

    const ext = droneCfg.hitboxHalfExtent;
    drone.hitbox.box.min.set(x - ext, y - ext, z - ext);
    drone.hitbox.box.max.set(x + ext, y + ext, z + ext);
  }

  function spawnDrone(angleOffset: number | null = null): Drone {
    const id = nextDroneId++;
    const angle = angleOffset ?? (fxClock * 0.7 + (drones.length * Math.PI));
    const group = new THREE.Group();
    group.name = `influencerDrone_${id}`;

    const body = new THREE.Mesh(droneBodyGeo, droneBodyMat);
    const ring = new THREE.Mesh(droneRingGeo, droneRingMat);
    ring.position.set(0, 0, 0.20);
    const face = new THREE.Mesh(droneFaceGeo, droneFaceMat);
    face.position.set(0, 0, 0.21);
    group.add(body, ring, face);

    const rotors: THREE.Mesh[] = [];
    for (const [rx, rz] of [[-0.24, -0.18], [0.24, -0.18], [-0.24, 0.18], [0.24, 0.18]]) {
      const rotor = new THREE.Mesh(droneRotorGeo, droneRotorMat);
      rotor.position.set(rx, 0.14, rz);
      group.add(rotor);
      rotors.push(rotor);
    }

    const cone = new THREE.Mesh(droneConeGeo, droneConeMat);
    cone.name = `influencerDroneSpotlight_${id}`;
    droneRoot.add(group, cone);

    const maxHp = Math.max(1, zombie.maxHealth * droneCfg.healthFraction);
    const hitbox: DroneHitbox = {
      part: 'weakpoint',
      kind: 'drone',
      droneId: id,
      box: new THREE.Box3(),
    };
    const drone: Drone = {
      id,
      angle,
      phase: id * 1.9,
      hp: maxHp,
      maxHp,
      position: new THREE.Vector3(),
      group,
      rotors,
      cone,
      hitbox,
    };
    drones.push(drone);
    syncDroneTransform(drone);
    setExtraHitboxActive(hitbox, true);
    playCue('influencerDroneLaunch', drone.position);
    effects?.splat(drone.position, UP, [droneCfg.spotlightColor, droneCfg.rimColor], 18);
    return drone;
  }

  function removeDroneAt(index: number): Drone | null {
    const [drone] = drones.splice(index, 1);
    if (!drone) return null;
    drone.group.removeFromParent();
    drone.cone.removeFromParent();
    setExtraHitboxActive(drone.hitbox, false);
    return drone;
  }

  function destroyDrone(drone: Drone, triggerSource: string | null | undefined, triggerWeaponId: string | null | undefined): void {
    if (disposed) return;
    const idx = drones.indexOf(drone);
    if (idx < 0) return;
    const popPos = drone.position.clone();
    removeDroneAt(idx);

    playCue('influencerDronePop', popPos);
    effects?.splat(popPos, UP, droneCfg.burstColors, 44);

    // "Feed Drop": wipe follower progress, brief "Signal Lost" stagger, and HP chunk on Skylar!
    zombie.followers = 0;
    triggered.clear();
    gainPause = Math.max(gainPause, droneCfg.staggerSeconds);
    signalLostLeft = Math.max(signalLostLeft, droneCfg.staggerSeconds);
    droneSpawnIn = Math.max(droneSpawnIn, droneCfg.respawnSeconds);
    zombie.velocity.x = 0;
    zombie.velocity.z = 0;
    onPhase('feedDrop');

    const chunk = zombie.maxHealth * droneCfg.feedDropChunkFraction;
    if (chunk > 0 && zombie.isAlive) {
      zombie.takeHit({
        damage: chunk,
        part: 'body',
        source: triggerSource ?? 'gun',
        weaponId: triggerWeaponId ?? null,
        mechanic: true,
      });
    }
    syncExtraHitboxes();
    syncVisualState();
  }

  function classifyDroneHit(point: THREE.Vector3 | null): Drone | null {
    if (drones.length === 0) return null;
    if (!point) return drones[0];
    let best = drones[0];
    let bestDist = Infinity;
    for (const d of drones) {
      d.hitbox.box.clampPoint(point, _vecB);
      const distSq = _vecB.distanceToSquared(point);
      if (distSq < bestDist) {
        bestDist = distSq;
        best = d;
      }
    }
    return best;
  }

  function syncExtraHitboxes(): void {
    if (disposed || !zombie.isAlive) {
      for (const d of drones) setExtraHitboxActive(d.hitbox, false);
      return;
    }
    for (const d of drones) {
      syncDroneTransform(d);
      setExtraHitboxActive(d.hitbox, true);
    }
  }

  function syncVisualState(): void {
    const staggered = signalLostLeft > 0;
    const chargingFlash = windup !== null;
    zombie.influencerSignalLost = staggered;
    zombie.influencerExposed = staggered;
    zombie.influencerPoseState = staggered ? 'signalLost' : (chargingFlash ? 'flashWindup' : 'filming');
    zombie.activeDroneCount = drones.length;
    zombie.phoneFlashWindup = windup;
    zombie.bossFlinchScale = (staggered || chargingFlash) ? 0.18 : 0.55;

    // Tone-only bossBarState (zero hint text above Skylar's health bar)
    const tone = staggered ? 'exposed' : chargingFlash ? 'warn' : 'guard';
    zombie.bossBarState = { notice: '', tone };
  }

  function spawnTrailSegment(): void {
    if (!scene) return;
    while (trailSegments.length >= trailCfg.maxSegments) {
      const oldest = trailSegments.shift();
      if (!oldest) break;
      oldest.mesh.removeFromParent();
      oldest.mat.dispose();
    }
    const mat = new THREE.MeshBasicMaterial({
      color: trailTex ? 0xffffff : (enrage.enraged ? 0x6ef7ff : 0xff4fd8),
      map: trailTex ?? null,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(trailGeo, mat);
    mesh.position.set(zombie.position.x, zombie.position.y + 0.92, zombie.position.z);
    mesh.rotation.y = Math.atan2(zombie.velocity.x, zombie.velocity.z);
    trailRoot.add(mesh);
    trailSegments.push({ mesh, mat, age: 0, maxAge: trailCfg.lifeSeconds });
  }

  function updateVisualFx(dt: number): void {
    fxClock += dt;

    // Orbit active aerial Ring-Light Camera Drones
    const speedMul = enrage.enraged ? 1.25 : 1;
    for (const d of drones) {
      d.angle += droneCfg.orbitSpeed * speedMul * dt;
      for (const rotor of d.rotors) rotor.rotation.y += dt * 28;
      syncDroneTransform(d);
    }
    droneConeMat.opacity = 0.18 + 0.08 * Math.sin(fxClock * 7);

    // Expanding white-pink Shutter-Iris 3D Telegraph during camera flash windup
    if (windup !== null) {
      const flashDur = Math.max(0.05, flash.windupSeconds ?? 1.1);
      const prog = THREE.MathUtils.clamp(1 - windup / flashDur, 0, 1);
      worldShutterGroup.visible = true;
      const fx = zombie.position.x - Math.sin(zombie.yaw) * 0.55;
      const fy = zombie.position.y + 1.48;
      const fz = zombie.position.z - Math.cos(zombie.yaw) * 0.55;
      worldShutterGroup.position.set(fx, fy, fz);
      worldShutterGroup.lookAt(player.position.x, player.position.y + (player.eyeHeight ?? 1.6), player.position.z);
      const s = 0.28 + prog * 1.42 + 0.06 * Math.sin(fxClock * 38);
      worldShutterGroup.scale.setScalar(s);
      shutterDisc.rotation.z = fxClock * (2.5 + prog * 6.0);
      shutterRing.rotation.z = -fxClock * 4.5;
      shutterDiscMat.opacity = 0.58 + prog * 0.40;
      shutterRingMat.color.setHex(prog > 0.72 ? 0xffffff : 0xff6ee0);
    } else {
      worldShutterGroup.visible = false;
    }

    // Bright vaporwave relocation trail while moving between Upper Ring & Court
    if (zombie.isAlive && signalLostLeft <= 0 && zombie.horizontalSpeed >= trailCfg.minSpeed) {
      trailTimer -= dt;
      if (trailTimer <= 0) {
        trailTimer = trailCfg.intervalSeconds;
        spawnTrailSegment();
      }
    } else {
      trailTimer = Math.min(trailTimer, 0.04);
    }
    for (let i = trailSegments.length - 1; i >= 0; i--) {
      const seg = trailSegments[i];
      seg.age += dt;
      const frac = 1 - seg.age / seg.maxAge;
      if (frac <= 0) {
        seg.mesh.removeFromParent();
        seg.mat.dispose();
        trailSegments.splice(i, 1);
      } else {
        seg.mat.opacity = frac * 0.68;
        seg.mesh.scale.set(0.7 + (1 - frac) * 0.45, frac * 0.85 + 0.15, 1);
      }
    }
  }

  zombie.updateExtraHitboxes = syncExtraHitboxes;
  zombie.onBeforeHit = ({ damage, part, source, weaponId, point, mechanic }) => {
    if (disposed || !zombie.isAlive) return null;
    if (mechanic) return { damageMultiplier: 1, feedback: 'weakpoint' };

    if (part === 'weakpoint' && drones.length > 0) {
      const targetDrone = classifyDroneHit(point);
      if (targetDrone) {
        if (effects && point) effects.splat(point, UP, [droneCfg.spotlightColor, droneCfg.rimColor], 14);
        return {
          damageMultiplier: 0.35, // drone absorbs the brunt; Feed Drop chunk lands on destruction
          feedback: 'weakpoint',
          onApplied: () => {
            if (disposed || !drones.includes(targetDrone)) return;
            targetDrone.hp -= damage;
            if (targetDrone.hp <= 0) destroyDrone(targetDrone, source, weaponId);
          },
        };
      }
    }

    if (signalLostLeft > 0) {
      return { damageMultiplier: droneCfg.exposedDamageMultiplier, feedback: 'exposed' };
    }

    // Active drones provide stream-shielding on body shots (skipped during phaseShiftTimer > 0)
    const isPrecision = source === 'gun' || source === 'melee';
    if (drones.length > 0 && part === 'body' && isPrecision && !(zombie.phaseShiftTimer > 0)) {
      if (effects && point) effects.splat(point, UP, [droneCfg.spotlightColor, droneCfg.rimColor, 0xffffff], 8);
      return { damageMultiplier: droneCfg.bodyDamageMultiplier, feedback: 'guarded' };
    }
    return null;
  };

  zombie.control = (dt, ctx) => {
    if (signalLostLeft > 0) {
      zombie.controlled = true;
      zombie.standStill(dt, ctx);
      return true;
    }
    // Advance close waypoints, then look ahead only across clear cells on the same floor.
    while (waypoint < path.length
      && Math.hypot(path[waypoint].x - zombie.position.x, path[waypoint].z - zombie.position.z) <= cfg.arriveMeters
      && Math.abs(path[waypoint].y - zombie.position.y) <= cfg.floorTolerance) {
      waypoint++;
    }
    let target: NavigationPoint3 | undefined = path[waypoint];
    if (target && !nav.rampAt(zombie.position.x, zombie.position.y, zombie.position.z)) {
      for (let i = waypoint + 1; i < Math.min(path.length, waypoint + cfg.lookAhead); i++) {
        if (Math.abs(path[i].y - zombie.position.y) > cfg.floorTolerance
          || !nav.clearLine(zombie.position.x, zombie.position.z, path[i].x, path[i].z, zombie.position.y)) break;
        target = path[i];
        waypoint = i;
      }
    }
    zombie.controlled = !target && !!spot;
    if (!target) {
      zombie.standStill(dt, ctx);
    } else {
      const dx = target.x - zombie.position.x;
      const dz = target.z - zombie.position.z;
      const d = Math.hypot(dx, dz);
      const speed = Math.min(zombie.speed * (zombie.speedMultiplier ?? 1) * zombie.slowFraction, d / dt);
      zombie.velocity.x = d > 0 ? (dx / d) * speed : 0;
      zombie.velocity.z = d > 0 ? (dz / d) * speed : 0;
      zombie.velocity.y = Math.max(zombie.velocity.y - feel.movement.gravity * dt, -feel.movement.maxFallSpeed);
      moveAndCollide(zombie.position, zombie.velocity, dt, zombie.type.radius, zombie.type.height, colliders, feel.movement.stepTolerance);
    }
    zombie.faceToward(player.position, dt);
    return true; // filming replaces the ordinary chase/attack loop entirely
  };

  syncVisualState();

  const behavior: InfluencerBehavior = {
    get spot() { return spot; },
    get drones() { return drones; },
    get signalLostLeft() { return signalLostLeft; },
    get trailCount() { return trailSegments.length; },
    onHit({ headshot }) {
      zombie.followers = Math.max(0, zombie.followers - (headshot ? followers.headshot : followers.hit));
      if (followers.hitPauseSeconds > 0) gainPause = Math.max(gainPause, followers.hitPauseSeconds);
    },
    updateActiveEffects(dt) {
      if (disposed) return;
      updateVisualFx(dt);
      syncExtraHitboxes();
      syncVisualState();
    },
    update(dt) {
      if (disposed) return;
      updateVisualFx(dt);
      if (zombie.state === 'spawning') {
        syncVisualState();
        return;
      }
      enrage.update();

      // Tick down "Signal Lost" stagger
      if (signalLostLeft > 0) {
        signalLostLeft = Math.max(0, signalLostLeft - dt);
      }

      // Launch hovering Ring-Light Camera Drones (1 normally, up to 2 when enraged)
      const desiredDrones = enrage.enraged ? droneCfg.maxActiveEnraged : droneCfg.maxActive;
      if (signalLostLeft <= 0 && drones.length < desiredDrones) {
        droneSpawnIn -= dt * enrage.cooldownRate();
        if (droneSpawnIn <= 1e-9) {
          const offsetAngle = drones.length > 0 ? drones[0].angle + Math.PI : null;
          spawnDrone(offsetAngle);
          droneSpawnIn = drones.length < desiredDrones ? 1.8 : droneCfg.respawnSeconds;
        }
      }

      // Follower bar gain (base + aerial drone stream pump; paused during hitPause or Signal Lost)
      gainPause = Math.max(0, gainPause - dt);
      const liveFans = followers.maxFansForGain > 0
        ? (zombies.zombies ?? []).filter((z) => z.isAlive && z.fanOwner === zombie).length
        : 0;
      if (signalLostLeft <= 0 && gainPause === 0 && !(followers.maxFansForGain > 0 && liveFans >= followers.maxFansForGain)) {
        const rateMul = enrage.enraged ? (zombie.type.enrage?.followerRateMultiplier ?? 1) : 1;
        const droneRate = drones.length * droneCfg.followerPerSecond;
        zombie.followers += (followers.perSecond + droneRate) * rateMul * dt;
      }
      for (const threshold of followers.thresholds) {
        if (zombie.followers >= threshold && !triggered.has(threshold)) {
          triggered.add(threshold);
          request(fans.perThreshold, 'followers');
        }
      }
      if (zombie.followers >= followers.viral) {
        zombie.followers = followers.resetTo;
        triggered = new Set(followers.thresholds.filter((t) => t <= followers.resetTo));
        request(fans.viralCount, 'viral');
      }
      while (pending > 0 && zombies.aliveCount < maxAliveForRound(rounds.round)) {
        if (!zombies.spawn(fans.type, null, { fanOwner: zombie, healthMultiplier: fans.healthFraction })) break;
        pending--;
      }

      // Filming spot relocation (Upper Ring <-> Court)
      if (signalLostLeft <= 0) {
        moveIn -= dt;
        const reachable = spot && nav.isWalkableAt(spot.x, spot.z, spot.y) && nav.distanceToTarget(spot.x, spot.z, spot.y) < Infinity;
        if ((!spot || !reachable || moveIn <= 0) && !nav.rampAt(zombie.position.x, zombie.position.y, zombie.position.z)) {
          const preferUpper = getRules?.().bossArenaTwists === true;
          const next = chooseFilmingSpot({ nav, player, zombie, colliders, config: cfg, preferUpper });
          spot = next?.position ?? null;
          path = next?.path ?? [];
          waypoint = 0;
          zombie.filmingSpot = spot;
          const relocateMul = enrage.enraged ? (zombie.type.enrage?.relocateMultiplier ?? 1) : 1;
          moveIn = cfg.relocateSeconds * relocateMul;
        }
      }

      // True Gaze-Dodge Camera Flash (strictly countered by looking away or cover; NOT bullet-interrupted)
      flashIn = Math.max(0, flashIn - dt * enrage.cooldownRate());
      if (windup !== null) {
        windup -= dt;
        if (windup <= 1e-9) {
          windup = null;
          flashIn = flash.cooldownSeconds;
          coord?.releaseCritical(zombie);
          playCue('influencerFlashSnap');
          player.getAim(eye, aim);
          const dx = zombie.position.x - eye.x;
          const dz = zombie.position.z - eye.z;
          const hDist = Math.hypot(dx, dz) || 1;
          const gazeDot = (dx * aim.x + dz * aim.z) / hDist;
          const caughtLooking = zombie.distanceTo(player) <= flash.range
            && !zombie.wallBetween(player, colliders)
            && gazeDot > (flash.gazeDotThreshold ?? 0.25);
          if (caughtLooking) {
            zombie.lastFlashDodged = false;
            events.emit('bossFlash', { zombie, ...flash });
            const burst = flash.caughtFanCount ?? 2;
            if (burst > 0) request(burst, 'flashCaught');
            effects?.splat(zombie.position.clone().setY(zombie.position.y + 1.5), UP, [0xffffff, 0xff6ee0, 0x6ef7ff], 28);
          } else {
            zombie.lastFlashDodged = true;
            onPhase('flashDodged');
          }
        }
      } else if (signalLostLeft <= 0 && flashIn === 0 && zombie.distanceTo(player) <= flash.range && !zombie.wallBetween(player, colliders)) {
        const flashWindup = flash.windupSeconds ?? 1.1;
        if (!coord || coord.requestCritical(zombie, { kind: 'flash', duration: flashWindup + 0.3 })) {
          windup = flashWindup;
          playCue('influencerFlashCharge');
          onPhase('flashWindup');
        }
      }

      syncExtraHitboxes();
      syncVisualState();
    },
    dispose(reason) {
      if (disposed) return;
      disposed = true;
      enrage.dispose();
      coord?.releaseOwner(zombie);

      while (drones.length > 0) removeDroneAt(drones.length - 1);
      while (trailSegments.length > 0) {
        const seg = trailSegments.pop();
        if (!seg) break;
        seg.mesh.removeFromParent();
        seg.mat.dispose();
      }
      fxGroup.removeFromParent();

      droneBodyGeo.dispose();
      droneRotorGeo.dispose();
      droneRingGeo.dispose();
      droneFaceGeo.dispose();
      droneConeGeo.dispose();
      droneBodyMat.dispose();
      droneRotorMat.dispose();
      droneRingMat.dispose();
      droneFaceMat.dispose();
      droneConeMat.dispose();
      droneRingTex?.dispose();

      shutterDiscGeo.dispose();
      shutterRingGeo.dispose();
      shutterDiscMat.dispose();
      shutterRingMat.dispose();
      shutterTex?.dispose();

      trailGeo.dispose();
      trailTex?.dispose();

      pending = 0;
      signalLostLeft = 0;
      windup = null;
      zombie.control = null;
      zombie.onBeforeHit = null;
      zombie.updateExtraHitboxes = null;
      zombie.bossBarState = null;
      zombie.bossFlinchScale = 1;
      zombie.controlled = false;
      zombie.filmingSpot = null;
      zombie.phoneFlashWindup = null;
      zombie.influencerSignalLost = false;
      zombie.influencerExposed = false;
      zombie.influencerPoseState = null;
      zombie.activeDroneCount = 0;
      zombies.dismissFans(zombie, reason === 'defeated' ? fans.leaveSeconds : 0);
    },
  };
  return behavior;
}
