// =============================================================================
// LORRAINE PRUITT (The Last Customer — "Final Sale" Rework)
// Unique combat verb: matador wall-crashing, jump-dodging, and close-quarters
// STAMP RETURNED finisher:
//  - Express Lane Cart Bull-Rush: scrolling red/gold floor corridor telegraph +
//    frontal shopping-cart armor (0.50x frontal body damage -> guarded sparks).
//    Bait her into a wall, pillar, van, or Atrium fountain to crash the cart,
//    spilling painted sale boxes and opening a 2.8 s flailing punish window
//    (1.75x damage taken, exposed feedback) + small crash HP chunk.
//  - Jumpable "Price Check" Purse Slam: telegraphed overhead giant-purse slam
//    releasing an expanding golden procedural "CLEARANCE" floor ring that
//    players can cleanly jump over.
//  - Dramatic "Speechless" Climax: exact damageFloor -> speechless ->
//    handReturn / Return to Sender finisher flow with pulsing golden
//    "STAMP RETURNED" beacon and sprinting shopper protectors.
// =============================================================================

import * as THREE from 'three';
import { feel } from '../../config/feel.ts';
import type {
  LastCustomerBossConfig,
  LastCustomerCartArmorConfig,
  LastCustomerPurseSlamConfig,
  LastCustomerWallCrashConfig,
} from '../../config/bosses.ts';
import type { BossBehavior, BossBehaviorOptions } from '../../game/bossDirector.ts';
import { returnToSender } from '../../weapons/returnToSender.js';
import { testJumpableRingHit } from '../../fx/groundWave.ts';
import type { Zombie } from '../zombie.ts';
import type { ZombieManagerPlayer } from '../zombieManager.ts';
import { createBossCuePlayer } from './bossAudio.ts';
import { createBossEnrage } from './enrage.ts';
import {
  createClearanceRingTexture,
  createExpressLaneTexture,
  createSaleBoxTexture,
} from './lastCustomerArt.js';

interface LastCustomerZombie extends Zombie {
  type: LastCustomerBossConfig;
  enraged: boolean;
  bossFlinchScale: number | null;
  lorrainePoseState: string | null;
  lorraineExposed: boolean;
  lorraineCartArmored: boolean;
  lorrainePurseProgress: number;
}

interface LastCustomerPlayer extends ZombieManagerPlayer {
  velocity: THREE.Vector3;
}

export type LastCustomerPursePhase = 'windup' | 'recover' | null;

export interface LastCustomerClearanceRing {
  group: THREE.Group;
  planeMat: THREE.MeshBasicMaterial;
  rimMat: THREE.MeshBasicMaterial;
  origin: THREE.Vector3;
  groundY: number;
  radius: number;
  maxRadius: number;
  speed: number;
  ringWidth: number;
  jumpClearanceY: number;
  floorTolerance: number;
  damage: number;
  pushSpeed: number;
  liftSpeed: number;
  hitPlayer: boolean;
}

export interface LastCustomerSpilledBox {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  groundY: number;
  age: number;
  maxAge: number;
}

/** The behaviour handle returned by createLastCustomerBehavior. */
export interface LastCustomerBehavior extends BossBehavior {
  readonly wallCrashLeft: number;
  readonly pursePhase: LastCustomerPursePhase;
  readonly rings: LastCustomerClearanceRing[];
  readonly spilledBoxes: LastCustomerSpilledBox[];
  triggerPurseSlam(): boolean;
  updateActiveEffects(dt: number): void;
}

const UP = new THREE.Vector3(0, 1, 0);

const DEFAULT_CART_ARMOR: LastCustomerCartArmorConfig = {
  frontalCos: 0.35,
  bodyMultiplier: 0.50,
  sparkColors: [0xdde4ee, 0xffd23f, 0xffffff],
};

const DEFAULT_WALL_CRASH: LastCustomerWallCrashConfig = {
  punishSeconds: 2.8,
  damageMultiplier: 1.75,
  chunkFraction: 0.06,
  spillCount: 5,
  spillColors: [0xd9443f, 0xf284ca, 0x5b8fc7, 0xffd23f, 0xf1e3c6],
};

const DEFAULT_PURSE_SLAM: LastCustomerPurseSlamConfig = {
  windupSeconds: 0.95,
  recoverSeconds: 0.65,
  cooldownSeconds: 7.5,
  initialCooldownSeconds: 3.5,
  minRange: 0,
  maxRange: 11.5,
  startRadius: 0.75,
  maxRadius: 8.5,
  speed: 6.8,
  ringWidth: 0.65,
  jumpClearanceY: 0.42,
  floorTolerance: 0.35,
  damage: 22,
  pushSpeed: 7.0,
  liftSpeed: 2.0,
  colors: [0xffd23f, 0xf284ca, 0xfff3c4],
  count: 42,
};

export function createLastCustomerBehavior(options: BossBehaviorOptions): LastCustomerBehavior {
  const {
    scene = null, zombies, rounds, map,
    events = null, onPhase, interactions, effects = null, sound = null,
    soundStage = null, state, getRules = null, coord = null,
  } = options;
  const zombie = options.zombie as LastCustomerZombie;
  const player = options.player as LastCustomerPlayer | null | undefined;
  const cfg = zombie.type.backup;
  const rush = zombie.type.speechlessRush;
  const hand = zombie.type.handReturn;
  const cartArmor: LastCustomerCartArmorConfig = { ...DEFAULT_CART_ARMOR, ...(zombie.type.cartArmor ?? {}) };
  const wallCrash: LastCustomerWallCrashConfig = { ...DEFAULT_WALL_CRASH, ...(zombie.type.wallCrash ?? {}) };
  const purseCfg: LastCustomerPurseSlamConfig = { ...DEFAULT_PURSE_SLAM, ...(zombie.type.purseSlam ?? {}) };
  const enrageCfg = zombie.type.enrage ?? null;

  const zonePoints = map.spawnPoints.filter(({ zone }) => zone === cfg.zone);
  const point = zombie.position.clone();
  const rushSource = {};
  const enrage = createBossEnrage({ zombie, effects, sound, onPhase, getRules });

  const playCue = createBossCuePlayer({ zombie, sound, soundStage, maxDistance: 44 });

  let disposed = false;

  // Dynamic FX group (safe from static batching)
  const fxGroup = new THREE.Group();
  fxGroup.name = 'lastCustomerFx';
  fxGroup.userData.dynamic = true;
  scene?.add(fxGroup);

  // Scrolling red/gold "EXPRESS LANE" charge corridor telegraph
  const laneTex: THREE.CanvasTexture | null = createExpressLaneTexture();
  const laneGeo = new THREE.PlaneGeometry(1, 1);
  const laneMat = new THREE.MeshBasicMaterial({
    color: laneTex ? 0xffffff : 0xd92d3a,
    map: laneTex ?? null,
    opacity: laneTex ? 0.86 : 0.36,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const laneMesh = new THREE.Mesh(laneGeo, laneMat);
  laneMesh.name = 'lastCustomerExpressLane';
  laneMesh.rotation.x = -Math.PI / 2;
  laneMesh.visible = false;
  fxGroup.add(laneMesh);

  // Ground warning ring under Lorraine during "Price Check" Purse Slam windup
  const warnGeo = new THREE.RingGeometry(0.55, 0.92, 28);
  const warnMat = new THREE.MeshBasicMaterial({
    color: 0xffd23f,
    opacity: 0.72,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });
  const slamWarnMesh = new THREE.Mesh(warnGeo, warnMat);
  slamWarnMesh.name = 'lastCustomerPurseWarn';
  slamWarnMesh.rotation.x = -Math.PI / 2;
  slamWarnMesh.visible = false;
  fxGroup.add(slamWarnMesh);

  // Expanding golden "CLEARANCE" shockwave ring shared geometry & texture
  const clearanceTex: THREE.CanvasTexture | null = createClearanceRingTexture();
  const ringPlaneGeo = new THREE.PlaneGeometry(2, 2);
  const ringRimGeo = new THREE.RingGeometry(0.88, 1.0, 36);
  const activeRings: LastCustomerClearanceRing[] = [];

  // Wall-crash spilled 3D painted sale boxes
  const boxGeo = new THREE.BoxGeometry(0.28, 0.22, 0.24);
  const saleTexA: THREE.CanvasTexture | null = createSaleBoxTexture('50% OFF', '#d92d3a');
  const saleTexB: THREE.CanvasTexture | null = createSaleBoxTexture('FINAL SALE', '#b02a72');
  const saleTexC: THREE.CanvasTexture | null = createSaleBoxTexture('CLEARANCE', '#2b6cb0');
  const spillTextures: (THREE.CanvasTexture | null)[] = [saleTexA, saleTexB, saleTexC];
  const spilledBoxes: LastCustomerSpilledBox[] = [];

  // Encounter state
  let threshold = 0;
  let pending = 0;
  let left = 0;
  let rushPending = false;
  let wallCrashLeft = 0;
  let pursePhase: LastCustomerPursePhase = null;
  let purseTimer = 0;
  let purseDuration = 1;
  let purseCooldown = purseCfg.initialCooldownSeconds;
  let queuedPurseSlam = false;
  let prevState = zombie.state;
  let lastChargeLeft = 0;
  let fxClock = 0;

  function spawnSpilledBoxes(): void {
    const count = Math.max(1, wallCrash.spillCount ?? 5);
    const fwdX = -Math.sin(zombie.yaw);
    const fwdZ = -Math.cos(zombie.yaw);
    const noseX = zombie.position.x + fwdX * 0.9;
    const noseZ = zombie.position.z + fwdZ * 0.9;
    const groundY = zombie.position.y;
    for (let i = 0; i < count; i++) {
      const tex = spillTextures[i % spillTextures.length];
      const fallbackColor = wallCrash.spillColors[i % wallCrash.spillColors.length] ?? 0xd9443f;
      const mat = new THREE.MeshStandardMaterial({
        color: tex ? 0xffffff : fallbackColor,
        map: tex ?? null,
        roughness: 0.55,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.name = 'lastCustomerSpilledBox';
      mesh.position.set(noseX, groundY + 0.85, noseZ);
      fxGroup.add(mesh);
      const spread = (i / Math.max(1, count - 1) - 0.5) * 2.1;
      const sideX = -fwdZ;
      const sideZ = fwdX;
      const outSpeed = 2.6 + (i % 3) * 0.9;
      spilledBoxes.push({
        mesh,
        mat,
        vx: fwdX * (outSpeed * 0.55) + sideX * spread * 2.6,
        vy: 3.4 + (i % 2) * 1.1,
        vz: fwdZ * (outSpeed * 0.55) + sideZ * spread * 2.6,
        rx: 5.5 + i * 1.4,
        ry: 4.0 + i * 1.1,
        groundY,
        age: 0,
        maxAge: Math.max(2.0, wallCrash.punishSeconds + 0.4),
      });
    }
  }

  function updateSpilledBoxes(dt: number): void {
    for (let i = spilledBoxes.length - 1; i >= 0; i--) {
      const b = spilledBoxes[i];
      b.age += dt;
      b.vy -= feel.movement.gravity * dt;
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.y += b.vy * dt;
      b.mesh.position.z += b.vz * dt;
      if (b.mesh.position.y <= b.groundY + 0.11) {
        b.mesh.position.y = b.groundY + 0.11;
        b.vy = Math.abs(b.vy) > 1.2 ? -b.vy * 0.35 : 0;
        b.vx *= 0.72;
        b.vz *= 0.72;
      } else {
        b.mesh.rotation.x += b.rx * dt;
        b.mesh.rotation.y += b.ry * dt;
      }
      if (b.age > b.maxAge - 0.5) {
        b.mat.opacity = Math.max(0, (b.maxAge - b.age) / 0.5);
      }
      if (b.age >= b.maxAge) {
        b.mesh.removeFromParent();
        b.mat.dispose();
        spilledBoxes.splice(i, 1);
      }
    }
  }

  function spawnClearanceRing(): LastCustomerClearanceRing {
    const origin = zombie.position.clone();
    const groundY = origin.y;
    const g = new THREE.Group();
    g.name = 'lastCustomerClearanceRing';
    g.position.set(origin.x, groundY + 0.04, origin.z);

    const planeMat = new THREE.MeshBasicMaterial({
      color: clearanceTex ? 0xffffff : 0xffd23f,
      map: clearanceTex ?? null,
      opacity: clearanceTex ? 0.92 : 0.62,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const plane = new THREE.Mesh(ringPlaneGeo, planeMat);
    plane.rotation.x = -Math.PI / 2;

    const rimMat = new THREE.MeshBasicMaterial({
      color: 0xffd23f,
      opacity: 0.85,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    const rim = new THREE.Mesh(ringRimGeo, rimMat);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.015;

    g.add(plane, rim);
    g.scale.set(purseCfg.startRadius, 1, purseCfg.startRadius);
    fxGroup.add(g);

    const ring: LastCustomerClearanceRing = {
      group: g,
      planeMat,
      rimMat,
      origin,
      groundY,
      radius: purseCfg.startRadius,
      maxRadius: purseCfg.maxRadius,
      speed: purseCfg.speed,
      ringWidth: purseCfg.ringWidth,
      jumpClearanceY: purseCfg.jumpClearanceY,
      floorTolerance: purseCfg.floorTolerance,
      damage: purseCfg.damage,
      pushSpeed: purseCfg.pushSpeed,
      liftSpeed: purseCfg.liftSpeed,
      hitPlayer: false,
    };
    activeRings.push(ring);
    effects?.splat(origin.clone().setY(groundY + 0.45), UP, purseCfg.colors, purseCfg.count);
    playCue('lorrainePurseSlam', origin);
    return ring;
  }

  function updateRings(dt: number): void {
    for (let i = activeRings.length - 1; i >= 0; i--) {
      const ring = activeRings[i];
      const prevRadius = ring.radius;
      ring.radius += ring.speed * dt;
      ring.group.scale.set(ring.radius, 1, ring.radius);
      ring.group.rotation.y += dt * 0.85;

      const fade = Math.max(0, Math.min(1, (ring.maxRadius - ring.radius) / 1.4));
      ring.planeMat.opacity = (clearanceTex ? 0.92 : 0.62) * fade;
      ring.rimMat.opacity = 0.85 * fade;

      if (!ring.hitPlayer && player && !state?.over) {
        const halfBand = ring.ringWidth * 0.5 + feel.player.radius;
        // Grounded players get tagged across the swept band; jumping cleanly over jumpClearanceY clears the ring!
        const hit = testJumpableRingHit({
          originX: ring.origin.x,
          originY: ring.groundY,
          originZ: ring.origin.z,
          targetX: player.position.x,
          targetY: player.position.y,
          targetZ: player.position.z,
          innerRadius: prevRadius - halfBand,
          outerRadius: ring.radius + halfBand,
          jumpClearanceY: ring.jumpClearanceY,
          floorTolerance: ring.floorTolerance,
        });
        if (hit) {
          ring.hitPlayer = true;
          const nx = hit.dist > 0.01 ? hit.dx / hit.dist : 0;
          const nz = hit.dist > 0.01 ? hit.dz / hit.dist : 1;
          player.velocity.x += nx * ring.pushSpeed;
          player.velocity.z += nz * ring.pushSpeed;
          player.velocity.y = Math.max(player.velocity.y, ring.liftSpeed);
          events?.emit?.('playerHit', {
            zombie,
            damage: ring.damage,
            source: 'purseSlam',
            attackerPosition: ring.origin.clone(),
            hitDirection: { x: -nx, z: -nz },
          });
        }
      }

      if (ring.radius >= ring.maxRadius) {
        ring.group.removeFromParent();
        ring.planeMat.dispose();
        ring.rimMat.dispose();
        activeRings.splice(i, 1);
      }
    }
  }

  function triggerWallCrash(): void {
    if (disposed || !zombie.isAlive || zombie.state === 'speechless') return;
    wallCrashLeft = wallCrash.punishSeconds;
    pursePhase = null;
    purseTimer = 0;
    slamWarnMesh.visible = false;
    coord?.releaseCritical(zombie);
    zombie.controlled = true;
    zombie.velocity.set(0, 0, 0);
    playCue('lorraineCartCrash');
    spawnSpilledBoxes();
    effects?.splat(zombie.position.clone().setY(zombie.position.y + 0.9), UP, wallCrash.spillColors, 36);

    const floor = zombie.type.damageFloor ?? 1;
    const maxChunk = Math.max(0, zombie.health - floor);
    const chunk = Math.min(maxChunk, zombie.maxHealth * wallCrash.chunkFraction);
    if (chunk > 0) {
      zombie.takeHit({
        damage: chunk,
        part: 'body',
        source: 'hazard',
        mechanic: true,
      });
    }
  }

  function startPurseSlam(): boolean {
    if (disposed || !zombie.isAlive || zombie.state === 'speechless' || wallCrashLeft > 0) return false;
    const windupMul = zombie.enraged ? (enrageCfg?.windupMultiplier ?? 0.85) : 1;
    const minWindup = enrageCfg?.minWindupSeconds ?? 0.4;
    purseDuration = Math.max(minWindup, purseCfg.windupSeconds * windupMul);
    purseTimer = purseDuration;
    pursePhase = 'windup';
    queuedPurseSlam = false;
    zombie.chargeLeft = 0;
    zombie.velocity.x = zombie.velocity.z = 0;
    if (zombie.state !== 'chasing') zombie.setState('chasing');
    zombie.controlled = true;
    playCue('lorrainePurseWindup');
    return true;
  }

  function updateExpressLane(dt: number): void {
    const show = wallCrashLeft <= 0 && !pursePhase && (zombie.state === 'chargeTelegraph' || zombie.state === 'charging');
    laneMesh.visible = show;
    if (!show) return;
    const dx = zombie.chargeDir ? zombie.chargeDir.x : -Math.sin(zombie.yaw);
    const dz = zombie.chargeDir ? zombie.chargeDir.z : -Math.cos(zombie.yaw);
    const maxMeters = zombie.type.charge?.maxMeters ?? 12;
    const overshoot = zombie.type.charge?.overshootMeters ?? 1.5;
    const len = zombie.state === 'charging'
      ? Math.max(1.5, zombie.chargeLeft ?? maxMeters)
      : Math.min(maxMeters, (player ? zombie.position.distanceTo(player.position) : 6) + overshoot);
    const width = (zombie.type.charge?.laneHalfWidth ?? 0.5) * 2.4;
    laneMesh.position.set(
      zombie.position.x + dx * (len * 0.5),
      zombie.position.y + 0.032,
      zombie.position.z + dz * (len * 0.5),
    );
    laneMesh.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx, -dz));
    laneMesh.scale.set(width, Math.max(1, len), 1);
    if (laneTex) {
      laneTex.repeat.set(1, Math.max(1, len / 2.2));
      laneTex.offset.y = (laneTex.offset.y - dt * (zombie.state === 'charging' ? 3.4 : 1.7)) % 1;
    }
  }

  function syncVisualState(): void {
    let poseState: string = zombie.state;
    if (zombie.state === 'speechless') poseState = 'speechless';
    else if (wallCrashLeft > 0) poseState = 'wallCrashed';
    else if (pursePhase === 'windup') poseState = 'purseWindup';
    else if (pursePhase === 'recover') poseState = 'purseSlam';

    zombie.lorrainePoseState = poseState;
    zombie.lorraineExposed = Boolean(zombie.state === 'speechless' || wallCrashLeft > 0 || zombie.state === 'crashed');
    zombie.lorraineCartArmored = Boolean(
      wallCrashLeft <= 0
      && (zombie.state === 'chargeTelegraph' || zombie.state === 'charging')
      && !(zombie.phaseShiftTimer > 0),
    );
    zombie.lorrainePurseProgress = pursePhase === 'windup'
      ? Math.max(0, Math.min(1, 1 - purseTimer / Math.max(0.05, purseDuration)))
      : 0;
    zombie.bossFlinchScale = (zombie.state === 'speechless' || wallCrashLeft > 0 || pursePhase || zombie.state === 'chargeTelegraph' || zombie.state === 'charging')
      ? 0.16
      : 0.55;

    // Tone-only boss bar state (zero hint text)
    const tone: 'guard' | 'warn' | 'exposed' = zombie.lorraineExposed
      ? 'exposed'
      : (zombie.lorraineCartArmored || pursePhase === 'windup')
        ? 'warn'
        : 'guard';
    zombie.bossBarState = { notice: '', tone };
  }

  // Frontal cart armor while charging + 1.75x exposed punish during wall-crash flail
  zombie.onBeforeHit = ({ part, source, direction, point: hitPoint, mechanic }) => {
    if (disposed || !zombie.isAlive) return null;
    if (mechanic) return { damageMultiplier: 1, feedback: 'weakpoint' };

    if (wallCrashLeft > 0) {
      // Avoid double-multiplying if zombie.state is still 'crashed'
      const baseMul = zombie.state === 'crashed' ? (zombie.type.charge?.crashDamageTakenMultiplier ?? 1) : 1;
      return {
        damageMultiplier: wallCrash.damageMultiplier / Math.max(0.01, baseMul),
        feedback: 'exposed',
      };
    }

    if (zombie.state === 'speechless') {
      return { damageMultiplier: 1, feedback: 'exposed' };
    }

    const isPrecision = source === 'gun' || source === 'melee';
    if ((zombie.state === 'chargeTelegraph' || zombie.state === 'charging')
      && part === 'body'
      && isPrecision
      && !(zombie.phaseShiftTimer > 0)) {
      const fwdX = -Math.sin(zombie.yaw);
      const fwdZ = -Math.cos(zombie.yaw);
      let frontalDot = 1;
      if (direction) {
        const len = Math.hypot(direction.x, direction.z);
        if (len > 1e-4) frontalDot = -(direction.x * fwdX + direction.z * fwdZ) / len;
      } else if (player) {
        const dx = player.position.x - zombie.position.x;
        const dz = player.position.z - zombie.position.z;
        const len = Math.hypot(dx, dz);
        if (len > 1e-4) frontalDot = (dx * fwdX + dz * fwdZ) / len;
      }
      if (frontalDot >= cartArmor.frontalCos) {
        if (effects && hitPoint) effects.splat(hitPoint, UP, cartArmor.sparkColors, 10);
        return { damageMultiplier: cartArmor.bodyMultiplier, feedback: 'guarded' };
      }
    }
    return null;
  };

  zombie.control = (dt, ctx) => {
    if (disposed || !zombie.isAlive) return false;
    if (zombie.state === 'speechless') {
      zombie.standStill(dt, ctx);
      return true;
    }
    if (wallCrashLeft > 0) {
      zombie.standStill(dt, ctx);
      wallCrashLeft = Math.max(0, wallCrashLeft - dt);
      if (wallCrashLeft <= 1e-9) {
        wallCrashLeft = 0;
        zombie.controlled = false;
        zombie.endCharge();
        syncVisualState();
        return false;
      }
      return true;
    }
    if (pursePhase) {
      zombie.standStill(dt, ctx);
      if (pursePhase === 'windup' && player) {
        zombie.faceToward(player.position, dt * 4);
      }
      return true;
    }
    zombie.controlled = false;
    return false;
  };

  const prompt = interactions.add({
    id: 'handReturn', label: hand.label, verb: hand.verb, priceLabel: hand.priceLabel,
    cost: 0, quiet: true, priority: hand.priority, holdSeconds: hand.holdSeconds,
    get position() { return point.copy(zombie.position).setY(zombie.position.y + hand.height); },
    available: () => !state.over && zombie.isAlive && zombie.state === 'speechless',
    use: () => returnToSender(zombie, { effects, sound, point: point.copy(zombie.position).setY(zombie.position.y + hand.height) }),
  });

  function rallySpeechlessProtectors(): void {
    if (!rush) return;
    for (const z of zombies?.zombies ?? []) {
      if (z === zombie || !z.isAlive || z.type.boss) continue;
      z.applyBuff(rushSource, { seconds: zombie.type.speechlessSeconds, speed: rush.speed });
    }
    if (getRules?.().allowBackupOverflow === true && rush.extraGuards > 0) {
      pending += rush.extraGuards;
      rushPending = true;
    }
  }

  function updateActiveEffects(dt: number): void {
    if (disposed) return;
    fxClock += dt;
    updateRings(dt);
    updateSpilledBoxes(dt);
  }

  syncVisualState();

  return {
    get wallCrashLeft() { return wallCrashLeft; },
    get pursePhase() { return pursePhase; },
    get rings() { return activeRings; },
    get spilledBoxes() { return spilledBoxes; },
    triggerPurseSlam: () => startPurseSlam(),
    updateActiveEffects,
    update(dt: number): void {
      if (disposed) return;
      updateActiveEffects(dt);
      if (zombie.state === 'spawning' && zombie.health > zombie.type.damageFloor) {
        prevState = zombie.state;
        syncVisualState();
        return;
      }

      enrage.update();

      // Detect wall / pillar / van / fountain collision during Express Lane cart charge
      if (prevState !== 'chargeTelegraph' && zombie.state === 'chargeTelegraph') {
        playCue('lorraineChargeLane');
      }
      if (prevState === 'charging' && zombie.state === 'crashed' && wallCrashLeft <= 0 && (lastChargeLeft > 0.15 || zombie.chargeLeft > 0.05)) {
        triggerWallCrash();
      }
      if (zombie.state === 'charging') {
        lastChargeLeft = zombie.chargeLeft;
      } else if (zombie.state !== 'crashed') {
        lastChargeLeft = 0;
      }
      prevState = zombie.state;

      if (coord) {
        if (zombie.state === 'chargeTelegraph' || zombie.state === 'charging' || pursePhase === 'windup') {
          coord.requestCritical(zombie, { kind: pursePhase ? 'purseSlam' : 'charge', duration: 1.6 });
        } else {
          coord.releaseCritical(zombie);
          if (zombie.state === 'chasing' && coord.hasOtherCritical(zombie)) {
            zombie.chargeCooldown = Math.max(zombie.chargeCooldown, 0.25);
          }
        }
      }

      if (zombie.state === 'speechless') {
        slamWarnMesh.visible = false;
        laneMesh.visible = false;
        left = Math.max(0, left - dt);
        if (left === 0) {
          zombie.health = zombie.maxHealth * zombie.type.recoverHealthFraction;
          zombie.controlled = false;
          rushPending = false;
          zombie.setState('chasing');
        }
      } else {
        // Backup thresholds queue Mall Walkers + a telegraphed jumpable Price Check Purse Slam
        while (threshold < cfg.thresholds.length && zombie.health <= zombie.maxHealth * cfg.thresholds[threshold]) {
          threshold += 1;
          pending += cfg.count;
          queuedPurseSlam = true;
          onPhase('backup');
        }

        // Check Speechless climax floor
        if (zombie.health <= zombie.type.damageFloor) {
          wallCrashLeft = 0;
          pursePhase = null;
          purseTimer = 0;
          queuedPurseSlam = false;
          slamWarnMesh.visible = false;
          laneMesh.visible = false;
          coord?.releaseCritical(zombie);
          zombie.setState('speechless');
          zombie.controlled = true;
          zombie.chargeLeft = 0;
          zombie.velocity.set(0, 0, 0);
          left = zombie.type.speechlessSeconds;
          playCue('lorraineSpeechless');
          rallySpeechlessProtectors();
          onPhase('speechless');
        } else {
          // Update Price Check Purse Slam state machine
          if (pursePhase === 'windup') {
            purseTimer -= dt;
            const prog = Math.max(0, Math.min(1, 1 - purseTimer / Math.max(0.05, purseDuration)));
            slamWarnMesh.visible = true;
            slamWarnMesh.position.set(zombie.position.x, zombie.position.y + 0.04, zombie.position.z);
            const s = 1.6 - 0.7 * prog + 0.12 * Math.sin(fxClock * 26);
            slamWarnMesh.scale.set(s, s, 1);
            warnMat.opacity = 0.45 + 0.45 * prog;
            if (purseTimer <= 1e-9) {
              slamWarnMesh.visible = false;
              spawnClearanceRing();
              pursePhase = 'recover';
              purseTimer = purseCfg.recoverSeconds;
              purseCooldown = purseCfg.cooldownSeconds;
              coord?.releaseCritical(zombie);
            }
          } else if (pursePhase === 'recover') {
            slamWarnMesh.visible = false;
            purseTimer -= dt;
            if (purseTimer <= 1e-9) {
              pursePhase = null;
              purseTimer = 0;
              zombie.controlled = false;
            }
          } else {
            slamWarnMesh.visible = false;
            if (wallCrashLeft <= 0 && zombie.state === 'chasing' && zombie.speed > 0) {
              purseCooldown = Math.max(0, purseCooldown - dt * enrage.cooldownRate());
              const dist = player ? zombie.position.distanceTo(player.position) : Infinity;
              const inRange = dist >= purseCfg.minRange && dist <= purseCfg.maxRange;
              if ((queuedPurseSlam || (purseCooldown <= 0 && inRange))
                && (!coord || coord.requestCritical(zombie, { kind: 'purseSlam', duration: purseCfg.windupSeconds + 0.4 }))) {
                startPurseSlam();
              }
            }
          }
          updateExpressLane(dt);
        }
      }

      const rules = getRules?.();
      const overflow = rules?.allowBackupOverflow === true;
      const fallback = rules?.bossSpawnFallback === true;
      const hasOpenZonePoint = zonePoints.some(({ zone }) => map.zones[zone]?.open);
      const baseOpts = fallback && !hasOpenZonePoint ? {} : { spawnPoints: zonePoints };
      while (pending > 0 && (overflow || rounds.remainingToSpawn > 0)) {
        const isOverflow = rounds.remainingToSpawn <= 0;
        const backupOpts = isOverflow ? { ...baseOpts, ignoreQuota: true, noRewards: true } : baseOpts;
        const spawned = rounds.spawnBackup(cfg.type, backupOpts);
        if (!spawned) break;
        if (rushPending && rush) {
          spawned.applyBuff(rushSource, { seconds: Math.max(1, left), speed: rush.speed });
        }
        pending -= 1;
      }

      syncVisualState();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      enrage.dispose();
      coord?.releaseOwner(zombie);
      pending = left = wallCrashLeft = purseTimer = 0;
      pursePhase = null;
      rushPending = queuedPurseSlam = false;
      zombie.control = null;
      zombie.controlled = false;
      zombie.onBeforeHit = null;
      zombie.bossBarState = null;
      zombie.lorrainePoseState = null;
      zombie.lorraineExposed = false;
      zombie.lorraineCartArmored = false;
      zombie.lorrainePurseProgress = 0;
      zombie.bossFlinchScale = 1;
      interactions.remove(prompt);

      for (const ring of activeRings) {
        ring.group.removeFromParent();
        ring.planeMat.dispose();
        ring.rimMat.dispose();
      }
      activeRings.length = 0;
      for (const b of spilledBoxes) {
        b.mesh.removeFromParent();
        b.mat.dispose();
      }
      spilledBoxes.length = 0;

      fxGroup.removeFromParent();
      laneGeo.dispose();
      laneMat.dispose();
      laneTex?.dispose?.();
      warnGeo.dispose();
      warnMat.dispose();
      ringPlaneGeo.dispose();
      ringRimGeo.dispose();
      clearanceTex?.dispose?.();
      boxGeo.dispose();
      for (const tex of spillTextures) tex?.dispose?.();
    },
  };
}
