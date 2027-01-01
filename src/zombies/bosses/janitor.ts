import * as THREE from 'three';
import { moveAndCollide, overlapsSolid, hasHeadroom, supportedFloorHeightAt } from '../../world/collision.ts';
import { raycastColliders } from '../../world/colliderGrid.ts';
import { feel } from '../../config/feel.ts';
import type { JanitorBossConfig } from '../../config/bosses.ts';
import type { BossBehavior, BossBehaviorOptions, BossPatch } from '../../game/bossDirector.ts';
import type { ColliderList } from '../../world/collision.ts';
import { createGroundWaves } from '../../fx/groundWave.js';
import type { Zombie, ZombieHitbox, ZombieUpdateContext } from '../zombie.ts';
import type { ZombieManagerPlayer } from '../zombieManager.ts';
import { createBossCuePlayer } from './bossAudio.ts';
import { computeJanitorTankWorldMatrix } from './janitorModel.js';
import {
  createWetPuddleTexture,
  createWetFloorSignTexture,
  createRushLaneTexture,
  createLandingRingTexture,
  createSweepArcTexture,
  createSudsWaveTexture,
} from './janitorArt.js';

export type JanitorAttackState =
  | 'approach'
  | 'bucketWindup'
  | 'bucketFlight'
  | 'rushTrack'
  | 'rushLocked'
  | 'rushing'
  | 'skidding'
  | 'down'
  | 'sweepWindup'
  | 'sweeping'
  | 'waveWindup'
  | 'waveActive'
  | 'recovery'
  | 'refill'
  | 'phaseShift';

export type JanitorRecoveryCause = 'dry' | 'abort' | 'bucket' | 'sweep' | 'wave' | 'tankStagger';
export type JanitorTankState = 'ready' | 'ruptured' | 'refilling';

export interface JanitorPoseState {
  attackState: JanitorAttackState;
  elapsed: number;
  duration: number;
  recoveryCause: JanitorRecoveryCause;
  fallSide: number;
  fallSeconds: number;
  getUpSeconds: number;
}

export interface JanitorCommittedPlan {
  id: number;
  startX: number;
  startZ: number;
  floorY: number;
  dirX: number;
  dirZ: number;
  travelDist: number;
  totalEndDist: number;
  halfWidth: number;
  mopReach: number;
  pinnedSlickId: number | null;
  escapeSide: number;
  escapeX: number;
  escapeZ: number;
  lockSeconds: number;
  traveled: number;
  skidTraveled: number;
  skidTargetDist: number;
  hitPlayer: boolean;
  isFirst: boolean;
}

export interface JanitorLob {
  start: THREE.Vector3;
  target: THREE.Vector3;
  radius: number;
  age: number;
  windupDuration: number;
  flightDuration: number;
  launched: boolean;
  blob: THREE.Group | null;
  outerRing: THREE.Mesh;
  skirt: THREE.Mesh;
  fillDisk: THREE.Mesh;
}

export interface JanitorSlickSnapshot {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  remaining: number;
  pinnedBy: number | null;
}

export interface JanitorDebugSnapshot {
  attackState: JanitorAttackState;
  attackId: number;
  phase: number;
  pendingPhase2: boolean;
  stateElapsed: number;
  stateDuration: number;
  recoveryCause: JanitorRecoveryCause;
  tankState: JanitorTankState;
  tankHp: number;
  tankMaxHp: number;
  abortsCount: number;
  lockedPlan: JanitorCommittedPlan | null;
  slicks: JanitorSlickSnapshot[];
  hasActiveLob: boolean;
  activeWaves: number;
  reservationOwner: string | null;
}

interface JanitorPatch extends BossPatch {
  mesh: THREE.Mesh;
  cone: THREE.Group;
  halo: THREE.Mesh;
  baited: boolean;
}

interface JanitorFlyingCone {
  cone: THREE.Group;
  vx: number;
  vy: number;
  vz: number;
  rotSpeed: number;
  age: number;
  maxAge: number;
}

interface JanitorEscapeCorridor {
  side: number;
  escapeX: number;
  escapeZ: number;
  requiredClear: number;
  neededTime: number;
  lockSeconds: number;
}

interface JanitorPlayer extends ZombieManagerPlayer {
  readonly grounded?: boolean;
  readonly reviveGrace?: boolean;
  readonly stats?: {
    readonly walkSpeed?: number;
    readonly strafeSpeed?: number;
    readonly surfaceSpeed?: number;
    readonly jumpVelocity?: number;
  } | null;
}

interface JanitorZombie extends Zombie {
  type: JanitorBossConfig;
  enraged: boolean;
  bossFlinchScale: number | null;
  janitorAttackState: JanitorAttackState | null;
  janitorDownPose: number;
  janitorFallSide: number;
  janitorDownExposed: boolean;
  janitorTankState: JanitorTankState | null;
  janitorTankRatio: number;
  janitorPoseState: JanitorPoseState | null;
  janitorDebug: (() => JanitorDebugSnapshot) | null;
}

/** The behaviour handle returned by createJanitorBehavior. */
export interface JanitorBehavior extends BossBehavior {
  readonly surfaceSpeed: number;
  readonly patches: readonly JanitorPatch[];
  readonly flyingLobs: JanitorLob[];
  readonly groundWaves: unknown[];
  readonly attackState: JanitorAttackState;
  readonly phase: number;
  readonly tankState: JanitorTankState;
  readonly tankHp: number;
  debugSnapshot(): JanitorDebugSnapshot;
  updateActiveEffects(dt: number): void;
  update(dt: number): number;
}

const UP = new THREE.Vector3(0, 1, 0);
const rayScratch = new THREE.Ray();
const hitScratch = new THREE.Vector3();
const probeVec = new THREE.Vector3();

function distPointToSegXZ(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-8) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

function raySegmentWallBlocked(ax: number, az: number, bx: number, bz: number, y: number, colliders: ColliderList): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist <= 1e-4) return false;
  rayScratch.origin.set(ax, y, az);
  rayScratch.direction.set(dx / dist, 0, dz / dist);
  return Boolean(raycastColliders(colliders, rayScratch, dist, hitScratch, { skipContainingOrigin: true }));
}

function hasSupportedFloorDisk(x: number, y: number, z: number, radius: number, colliders: ColliderList, floorTolerance: number): number | null {
  const centerY = supportedFloorHeightAt(x, y, z, colliders, floorTolerance);
  if (centerY === null) return null;
  const samples = 8;
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * Math.PI * 2;
    const sy = supportedFloorHeightAt(x + Math.cos(a) * radius, centerY, z + Math.sin(a) * radius, colliders, floorTolerance);
    if (sy === null) return null;
  }
  return centerY;
}

// Mopwater Murray rework:
//  - Central loop: Slosh Toss (Wet Floor Sign slick) -> committed Scrub Rush -> sidestep -> wipeout slip-crash (14% chunk + 2.25x down).
//  - Secondary loop: Dry sidestep -> flank oversized Backpack Bleach Tank (12% burst + spills a fresh Wet Floor Sign slick under Murray).
//  - Frontal push-mop brace (0.65x body deflection with grey 'guarded' hitmarker; headshots & flank/rear stay 1.0x) teaches players at the crosshair.
//  - Eye-level 3D world telegraphs (standing yellow A-frame Wet Floor signs, 3D raised rush curbs, parabolic slosh arc, 0.40m 3D foam wave wall) + 3D spatial audio.
export function createJanitorBehavior(options: BossBehaviorOptions): JanitorBehavior {
  const {
    scene, colliders, health = null, zombies = null, events = null, effects = null, sound = null, soundStage = null, onPhase, coord = null,
  } = options;
  const zombie = options.zombie as JanitorZombie;
  const player = options.player as JanitorPlayer;
  const wetCfg = zombie.type.wetFloor;
  const bucketCfg = zombie.type.bucketToss;
  const rushCfg = zombie.type.rush;
  const sweepCfg = zombie.type.sweep;
  const tankCfg = zombie.type.tank;
  const sudsCfg = zombie.type.sudsWave;
  const enrageCfg = zombie.type.enrage;
  const guardCfg = zombie.type.guard ?? null;

  const playCue = createBossCuePlayer({ zombie, sound, soundStage });

  let disposed = false;
  zombie.skipGenericMelee = true;
  zombie.enraged = false;

  // Scene groups & reusable geometries/materials (marked dynamic for static batching safety).
  const group = new THREE.Group();
  group.name = 'janitorWetFloor';
  group.userData.dynamic = true;
  scene.add(group);

  const fxGroup = new THREE.Group();
  fxGroup.name = 'janitorFx';
  fxGroup.userData.dynamic = true;
  scene.add(fxGroup);

  const puddleTex: THREE.CanvasTexture | null = createWetPuddleTexture();
  const signTex: THREE.CanvasTexture | null = createWetFloorSignTexture();
  const rushLaneTex: THREE.CanvasTexture | null = createRushLaneTexture();
  const landingRingTex: THREE.CanvasTexture | null = createLandingRingTexture();
  const sweepArcTex: THREE.CanvasTexture | null = createSweepArcTexture();
  const sudsWaveTex: THREE.CanvasTexture | null = createSudsWaveTexture();

  const unitFillGeo = new THREE.CircleGeometry(1, wetCfg.segments);
  const unitRimGeo = new THREE.RingGeometry(1 - wetCfg.rimWidth / wetCfg.radius, 1, wetCfg.segments);
  const patchFillMat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial = puddleTex
    ? new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: puddleTex,
        roughness: 0.14,
        metalness: 0.15,
        emissive: new THREE.Color(0x165a68),
        emissiveIntensity: 0.42,
        opacity: 0.92,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    : new THREE.MeshBasicMaterial({
        color: wetCfg.color, opacity: wetCfg.opacity, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      });
  const patchRimMat = new THREE.MeshBasicMaterial({
    color: wetCfg.rim, opacity: puddleTex ? 0.22 : wetCfg.rimOpacity, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
  });
  const puddleBubbleGeo = new THREE.SphereGeometry(0.065, 6, 5);
  const puddleBubbleMat = new THREE.MeshStandardMaterial({
    color: 0xeefcff, emissive: 0x3ec8dc, emissiveIntensity: 0.35, roughness: 0.2, transparent: true, opacity: 0.78,
  });

  // Shared geometries & materials for standing 3D CAUTION: WET FLOOR A-frame signs inside slicks.
  const coneH = wetCfg.coneHeight ?? 0.68;
  const conePanelGeo = new THREE.BoxGeometry(0.38, coneH, 0.028);
  const coneHingeGeo = new THREE.BoxGeometry(0.38, 0.045, 0.07);
  const coneHaloGeo = new THREE.RingGeometry(0.36, 0.56, 22);
  const coneYellowMat = new THREE.MeshStandardMaterial({ color: 0xf6c828, roughness: 0.42, flatShading: true });
  const coneSignFaceMat = new THREE.MeshStandardMaterial({
    color: signTex ? 0xffffff : 0xffd23f,
    map: signTex ?? null,
    roughness: 0.40,
  });
  const conePanelMats = [coneYellowMat, coneYellowMat, coneYellowMat, coneYellowMat, coneSignFaceMat, coneSignFaceMat];
  const coneHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffe14d, opacity: 0.88, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });

  function createWetFloorCone(): { cone: THREE.Group; halo: THREE.Mesh } {
    const cone = new THREE.Group();
    cone.name = 'janitorWetFloorCone';
    const front = new THREE.Mesh(conePanelGeo, conePanelMats);
    front.position.set(0, coneH * 0.48, 0.115);
    front.rotation.x = -0.22;
    const back = new THREE.Mesh(conePanelGeo, conePanelMats);
    back.position.set(0, coneH * 0.48, -0.115);
    back.rotation.x = 0.22;
    const hinge = new THREE.Mesh(coneHingeGeo, coneYellowMat);
    hinge.position.set(0, coneH * 0.94, 0);
    const halo = new THREE.Mesh(coneHaloGeo, coneHaloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.03;
    halo.visible = false;
    cone.add(front, back, hinge, halo);
    return { cone, halo };
  }

  // Bucket lob projectile (multi-puff soapy splash cluster) + painted caution landing ring + subtle ripple collar + droplet arc.
  const lobSphereGeo = new THREE.SphereGeometry(0.19, 8, 6);
  const lobPuffGeo = new THREE.SphereGeometry(0.11, 7, 5);
  const lobSphereMat = new THREE.MeshStandardMaterial({
    color: 0x56dff0, emissive: 0x1ea4ba, emissiveIntensity: 0.45, roughness: 0.2, flatShading: true,
  });
  const lobFoamMat = new THREE.MeshStandardMaterial({
    color: 0xeefcff, emissive: 0x56dff0, emissiveIntensity: 0.35, roughness: 0.25, flatShading: true,
  });
  const lobOuterGeo: THREE.BufferGeometry = landingRingTex
    ? new THREE.CircleGeometry(1, wetCfg.segments)
    : new THREE.RingGeometry(0.88, 1.0, wetCfg.segments);
  const lobSkirtGeo = new THREE.CylinderGeometry(1, 1, 0.07, wetCfg.segments, 1, true);
  const lobOuterMat = new THREE.MeshBasicMaterial({
    color: landingRingTex ? 0xffffff : (wetCfg.outerRim ?? 0xffd23f),
    map: landingRingTex ?? null,
    opacity: 0.92,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });
  const lobSkirtMat = new THREE.MeshBasicMaterial({
    color: wetCfg.color, opacity: 0.28, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const lobFillMat = new THREE.MeshBasicMaterial({
    color: wetCfg.color, opacity: 0.26, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const lobArcBeadGeo = new THREE.SphereGeometry(0.058, 6, 5);
  const lobArcBeadMat = new THREE.MeshBasicMaterial({ color: 0xc8fbff, transparent: true, opacity: 0.72 });
  const lobArcBeads = Array.from({ length: 7 }, () => {
    const b = new THREE.Mesh(lobArcBeadGeo, lobArcBeadMat);
    b.visible = false;
    fxGroup.add(b);
    return b;
  });

  function createLobSplashCluster(): THREE.Group {
    const cluster = new THREE.Group();
    cluster.name = 'janitorBucketBlob';
    cluster.userData.dynamic = true;
    cluster.add(new THREE.Mesh(lobSphereGeo, lobSphereMat));
    const offsets: readonly (readonly [number, number, number])[] = [[0.14, 0.08, 0.05], [-0.13, 0.06, -0.06], [0.04, -0.11, 0.12], [-0.07, -0.08, -0.12]];
    for (const [ox, oy, oz] of offsets) {
      const p = new THREE.Mesh(lobPuffGeo, lobFoamMat);
      p.position.set(ox, oy, oz);
      cluster.add(p);
    }
    return cluster;
  }

  // Rush lane: scrolling black-and-yellow hazard stripes & forward chevrons + low-profile brushed safety trim curbs.
  const laneGroup = new THREE.Group();
  laneGroup.name = 'janitorRushLane';
  laneGroup.visible = false;
  const laneFillGeo = new THREE.PlaneGeometry(1, 1);
  const laneFillMat = new THREE.MeshBasicMaterial({
    color: rushLaneTex ? 0xffffff : rushCfg.trackColor,
    map: rushLaneTex ?? null,
    opacity: 0.78,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const laneFloor = new THREE.Mesh(laneFillGeo, laneFillMat);
  laneFloor.rotation.x = -Math.PI / 2;
  laneGroup.add(laneFloor);

  const railGeo = new THREE.BoxGeometry(0.055, 0.065, 1);
  const railMat = new THREE.MeshStandardMaterial({
    color: rushCfg.trackColor, emissive: new THREE.Color(rushCfg.trackColor), emissiveIntensity: 0.35,
    roughness: 0.45, transparent: true, opacity: 0.85,
  });
  const leftRail = new THREE.Mesh(railGeo, railMat);
  const rightRail = new THREE.Mesh(railGeo, railMat);
  const endBumperGeo = new THREE.BoxGeometry(1, 0.08, 0.10);
  const endBumperMat = new THREE.MeshStandardMaterial({
    color: rushCfg.borderColor, roughness: 0.55, transparent: true, opacity: 0.88,
  });
  const endBumper = new THREE.Mesh(endBumperGeo, endBumperMat);
  laneGroup.add(leftRail, rightRail, endBumper);
  fxGroup.add(laneGroup);

  // First-rush teaching safe-exit zone outline.
  const safeExitGeo = new THREE.RingGeometry(0.45, 0.60, 20);
  const safeExitMat = new THREE.MeshBasicMaterial({
    color: rushCfg.safeExitColor, opacity: 0.88, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
  });
  const safeExitMesh = new THREE.Mesh(safeExitGeo, safeExitMat);
  safeExitMesh.name = 'janitorSafeExit';
  safeExitMesh.rotation.x = -Math.PI / 2;
  safeExitMesh.visible = false;
  fxGroup.add(safeExitMesh);

  // Close sweep arc indicator: feathered soapy crescent + low frothy splash lip.
  const sweepRad = (sweepCfg.arcDegrees * Math.PI) / 180;
  const sweepGroup = new THREE.Group();
  sweepGroup.name = 'janitorSweepArc';
  sweepGroup.visible = false;
  const sweepGeo = new THREE.CircleGeometry(sweepCfg.reach, 20, Math.PI / 2 - sweepRad / 2, sweepRad);
  const sweepMat = new THREE.MeshBasicMaterial({
    color: sweepArcTex ? 0xffffff : sweepCfg.trackColor,
    map: sweepArcTex ?? null,
    opacity: 0.72,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const sweepFloor = new THREE.Mesh(sweepGeo, sweepMat);
  sweepFloor.rotation.x = -Math.PI / 2;
  const sweepRibGeo = new THREE.CylinderGeometry(sweepCfg.reach, sweepCfg.reach, 0.08, 20, 1, true, Math.PI - sweepRad / 2, sweepRad);
  const sweepRibMat = new THREE.MeshBasicMaterial({ color: 0xffe8a3, opacity: 0.42, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const sweepRib = new THREE.Mesh(sweepRibGeo, sweepRibMat);
  sweepRib.position.y = 0.04;
  sweepGroup.add(sweepFloor, sweepRib);
  fxGroup.add(sweepGroup);

  // Wave windup gathering 3D soapy foam collar at Murray's feet.
  const wavePrepGeo = new THREE.CylinderGeometry(sudsCfg.startRadius, sudsCfg.startRadius * 0.82, 0.30, 28, 1, true);
  const wavePrepMat = new THREE.MeshStandardMaterial({
    color: sudsWaveTex ? 0xffffff : sudsCfg.rimColor,
    map: sudsWaveTex ?? null,
    emissive: new THREE.Color(sudsCfg.color),
    emissiveIntensity: 0.35,
    roughness: 0.25,
    opacity: 0.88,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wavePrepMesh = new THREE.Mesh(wavePrepGeo, wavePrepMat);
  wavePrepMesh.name = 'janitorWavePrep';
  wavePrepMesh.visible = false;
  fxGroup.add(wavePrepMesh);

  const groundWaves = createGroundWaves({ scene, player, health, events, sound, soundStage, effects, colliders });

  // Flying/spinning cones knocked airborne when Murray wipes out on a Wet Floor sign.
  const flyingCones: JanitorFlyingCone[] = [];
  let fxClock = 0;

  // Authoritative encounter state
  let attackState: JanitorAttackState = 'approach';
  let attackId = 0;
  let stateElapsed = 0;
  let stateDuration = 0;
  let recoveryCause: JanitorRecoveryCause = 'dry';
  let phase = 1;
  let pendingPhase2 = false;
  let firstBucketDone = false;
  let firstRushDone = false;
  let rushesSinceWave = 0;
  let abortsCount = 0;

  let bucketCooldown = bucketCfg.initialCooldownSeconds;
  let rushCooldown = rushCfg.initialCooldownSeconds;
  let sweepCooldown = 0;
  let waveCooldown = sudsCfg.initialCooldownSeconds;

  // Discrete slicks & active bucket lob
  let nextSlickId = 1;
  const patches: JanitorPatch[] = [];
  let activeLob: JanitorLob | null = null;
  let surfaceSpeed = 1;

  // Committed rush plan
  let rushDirX = 0;
  let rushDirZ = -1;
  let committedPlan: JanitorCommittedPlan | null = null;
  let sweepYaw = 0;
  let sweepHitPlayer = false;

  // Optional shoulder Bleach Tank state
  const tankMaxHp = Math.max(1, zombie.maxHealth * tankCfg.healthFraction);
  let tankHp = tankMaxHp;
  let tankState: JanitorTankState = 'ready';

  const [tw, th, td] = tankCfg.size;
  const tankLocalBox = new THREE.Box3(
    new THREE.Vector3(-tw * 0.5, -th * 0.5, -td * 0.5),
    new THREE.Vector3(tw * 0.5, th * 0.5, td * 0.5),
  );
  const tankToWorld = new THREE.Matrix4();
  const tankToLocal = new THREE.Matrix4();
  const tankHitbox: ZombieHitbox = { part: 'weakpoint', box: new THREE.Box3(), localBox: tankLocalBox, toLocal: tankToLocal, toWorld: tankToWorld };

  function maxPatchesAllowed(): number {
    return phase >= 2 ? (wetCfg.phase2MaxPatches ?? 4) : wetCfg.maxPatches;
  }

  function isStableDown(): boolean {
    if (attackState !== 'down') return false;
    return stateElapsed >= rushCfg.downFallSeconds && stateElapsed < rushCfg.downFallSeconds + rushCfg.downStableSeconds;
  }

  function currentDownPose(): number {
    if (attackState !== 'down') return 0;
    const fallDur = rushCfg.downFallSeconds;
    const getUpDur = rushCfg.downGetUpSeconds;
    const left = Math.max(0, stateDuration - stateElapsed);
    if (stateElapsed < fallDur) return Math.min(1, stateElapsed / Math.max(0.01, fallDur));
    if (left < getUpDur) return Math.min(1, left / Math.max(0.01, getUpDur));
    return 1;
  }

  function setAttackState(next: JanitorAttackState, duration = 0): void {
    attackState = next;
    stateElapsed = 0;
    stateDuration = duration;
    zombie.controlled = next !== 'approach';
    if (next !== 'rushTrack' && next !== 'rushLocked' && next !== 'rushing' && next !== 'skidding') {
      laneGroup.visible = false;
      safeExitMesh.visible = false;
      for (let i = 0; i < patches.length; i++) patches[i].baited = false;
    }
    if (next !== 'sweepWindup' && next !== 'sweeping') {
      sweepGroup.visible = false;
    }
    if (next !== 'waveWindup') {
      wavePrepMesh.visible = false;
    }
    if (next !== 'bucketWindup') {
      for (let i = 0; i < lobArcBeads.length; i++) lobArcBeads[i].visible = false;
    }
    syncPoseAndHud();
  }

  function releaseSlickPin(id: number | null | undefined = committedPlan?.pinnedSlickId): void {
    if (!id) return;
    const patch = patches.find((p) => p.id === id);
    if (patch && (!committedPlan || patch.pinnedBy === committedPlan.id)) {
      patch.pinnedBy = null;
    }
  }

  function releaseReservations(): void {
    coord?.clearSpawnZones(zombie);
    coord?.releaseCritical(zombie);
  }

  function clearActiveLob(): void {
    if (!activeLob) return;
    activeLob.blob?.removeFromParent();
    activeLob.outerRing?.removeFromParent();
    activeLob.skirt?.removeFromParent();
    activeLob.fillDisk?.removeFromParent();
    for (let i = 0; i < lobArcBeads.length; i++) lobArcBeads[i].visible = false;
    activeLob = null;
  }

  function updateSurfaceSpeed(): void {
    const { x, y, z } = player.position;
    const wet = Boolean(player.grounded) && patches.some((p) =>
      Math.abs(y - p.position.y) <= wetCfg.floorTolerance
      && Math.hypot(x - p.position.x, z - p.position.z) <= p.radius,
    );
    surfaceSpeed = wet ? wetCfg.speedFraction : 1;
  }

  function removePatchAt(index: number, splash = false, launchDir: { x: number; z: number } | null = null): void {
    const [p] = patches.splice(index, 1);
    if (!p) return;
    p.mesh.removeFromParent();
    if (p.cone) {
      if (splash && launchDir) {
        p.cone.position.set(p.position.x, p.position.y + 0.05, p.position.z);
        if (p.halo) p.halo.visible = false;
        fxGroup.add(p.cone);
        flyingCones.push({
          cone: p.cone,
          vx: launchDir.x * 4.8 + (Math.random() - 0.5) * 2.2,
          vy: 5.4,
          vz: launchDir.z * 4.8 + (Math.random() - 0.5) * 2.2,
          rotSpeed: 10.5,
          age: 0,
          maxAge: 0.9,
        });
      } else {
        p.cone.removeFromParent();
      }
    }
    if (splash && effects) {
      effects.splat(p.position.clone().setY(p.position.y + 0.18), UP, bucketCfg.splashColors, 26);
    }
    updateSurfaceSpeed();
  }

  function findValidSlickSpot(tx: number, ty: number, tz: number): { position: THREE.Vector3; radius: number } | null {
    const candidates: [number, number][] = [[0, 0]];
    for (const dist of [0.8, 1.5]) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        candidates.push([Math.cos(a) * dist, Math.sin(a) * dist]);
      }
    }
    for (const [ox, oz] of candidates) {
      const cx = tx + ox;
      const cz = tz + oz;
      for (let r = wetCfg.radius; r >= wetCfg.minRadius - 1e-4; r -= wetCfg.radiusStep) {
        const radius = Math.max(wetCfg.minRadius, Number(r.toFixed(3)));
        const floorY = hasSupportedFloorDisk(cx, ty, cz, radius * 0.92, colliders, wetCfg.floorTolerance);
        if (floorY === null) continue;
        probeVec.set(cx, floorY, cz);
        if (overlapsSolid(probeVec, radius, wetCfg.clearanceHeight, colliders, 0.05, 0.02)) continue;
        // Avoid painting directly on top of an existing slick center.
        if (patches.some((p) => Math.abs(p.position.y - floorY) <= wetCfg.floorTolerance && Math.hypot(p.position.x - cx, p.position.z - cz) < Math.max(0.7, radius * 0.75))) {
          continue;
        }
        return { position: new THREE.Vector3(cx, floorY, cz), radius };
      }
    }
    return null;
  }

  function createSlickAt(position: THREE.Vector3, radius: number): JanitorPatch {
    const cap = maxPatchesAllowed();
    while (patches.length >= cap) {
      const evictIdx = patches.findIndex((p) => p.pinnedBy === null);
      if (evictIdx === -1) break; // Never evict a pinned slick
      removePatchAt(evictIdx, false);
    }
    const mesh = new THREE.Mesh(unitFillGeo, patchFillMat);
    mesh.name = 'janitorPuddle';
    mesh.userData.dynamic = true;
    const rimMesh = new THREE.Mesh(unitRimGeo, patchRimMat);
    mesh.add(rimMesh);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = (nextSlickId * 1.9) % (Math.PI * 2);
    mesh.scale.set(radius, radius, 1);
    mesh.position.set(position.x, position.y + wetCfg.surfaceOffset, position.z);
    // Cluster a few 3D soap-bubble puffs around the puddle rim for depth from FPS eye level.
    for (let b = 0; b < 5; b++) {
      const a = (b / 5) * Math.PI * 2 + (nextSlickId * 0.7);
      const dist = 0.72 + (b % 2) * 0.14;
      const puff = new THREE.Mesh(puddleBubbleGeo, puddleBubbleMat);
      puff.position.set(Math.cos(a) * dist, Math.sin(a) * dist, 0.035 / Math.max(0.5, radius));
      puff.scale.set(1 / radius, 1 / radius, 0.65);
      mesh.add(puff);
    }
    group.add(mesh);
    const { cone, halo } = createWetFloorCone();
    cone.position.set(position.x, position.y, position.z);
    cone.rotation.y = Math.atan2(player.position.x - position.x, player.position.z - position.z);
    group.add(cone);
    const patch: JanitorPatch = {
      id: nextSlickId++, position: position.clone(), radius, mesh, cone, halo,
      remaining: wetCfg.seconds, pinnedBy: null, baited: false,
    };
    patches.push(patch);
    updateSurfaceSpeed();
    return patch;
  }

  // --- Fairness & Safety Planning --------------------------------------------

  function getLivingBlockers(): Zombie[] {
    const list = zombies?.zombies ?? [];
    const out: Zombie[] = [];
    for (let i = 0; i < list.length; i++) {
      const z = list[i];
      if (!z.isAlive || z === zombie || z.state === 'spawning') continue;
      out.push(z);
    }
    return out;
  }

  function isPointBlockedByBody(x: number, y: number, z: number, playerRadius: number, blockers: readonly Zombie[]): boolean {
    for (let i = 0; i < blockers.length; i++) {
      const b = blockers[i];
      if (b.position.y >= y + feel.player.height || b.position.y + b.type.height <= y) continue;
      const minDist = playerRadius + b.type.radius + 0.08;
      if (Math.hypot(x - b.position.x, z - b.position.z) < minDist) return true;
    }
    return false;
  }

  function validateEscapeCorridor(
    planStartX: number,
    planStartZ: number,
    _floorY: number,
    dirX: number,
    dirZ: number,
    halfWidth: number,
    baseLockSeconds: number,
  ): JanitorEscapeCorridor | null {
    const px = player.position.x;
    const pz = player.position.z;
    const py = player.position.y;
    const stats = player.stats;
    const walkSpeed = stats?.walkSpeed ?? feel.movement.walkSpeed;
    const strafeMul = stats?.strafeSpeed ?? feel.movement.strafeMultiplier;
    const surf = Math.min(stats?.surfaceSpeed ?? 1, surfaceSpeed);
    const actualStrafeSpeed = Math.max(0.5, walkSpeed * strafeMul * surf);
    const accel = feel.movement.groundAcceleration;
    const accelTime = Math.max(rushCfg.accelMarginSeconds, actualStrafeSpeed / Math.max(1, accel) * 0.5);
    const playerRadius = feel.player.radius;
    const blockers = getLivingBlockers();

    // Perpendicular right vector (-dirZ, dirX)
    const perpX = -dirZ;
    const perpZ = dirX;
    const relX = px - planStartX;
    const relZ = pz - planStartZ;
    const signedLat = relX * perpX + relZ * perpZ;

    // If the player has already stepped clear of the committed lane, they are already safe!
    if (Math.abs(signedLat) >= halfWidth + playerRadius + 0.05) {
      return {
        side: signedLat >= 0 ? 1 : -1,
        escapeX: px,
        escapeZ: pz,
        requiredClear: 0,
        neededTime: 0,
        lockSeconds: baseLockSeconds,
      };
    }

    let best: JanitorEscapeCorridor | null = null;
    for (const side of [1, -1]) {
      const sx = perpX * side;
      const sz = perpZ * side;
      // Lateral distance needed from player's current position to clear halfWidth + playerRadius + escapeMargin.
      const currentTowardSide = signedLat * side;
      const requiredClear = Math.max(0.25, (halfWidth + playerRadius + rushCfg.escapeMargin) - currentTowardSide);
      // Verify static world collision, floor support, and living blockers along the escape corridor.
      let clear = true;
      const steps = Math.max(3, Math.ceil(requiredClear / 0.25));
      for (let i = 1; i <= steps; i++) {
        const d = (requiredClear * i) / steps;
        const tx = px + sx * d;
        const tz = pz + sz * d;
        probeVec.set(tx, py, tz);
        if (overlapsSolid(probeVec, playerRadius, feel.player.height, colliders, feel.movement.stepTolerance, 0.01)) {
          clear = false;
          break;
        }
        if (supportedFloorHeightAt(tx, py, tz, colliders, 0.45) === null) {
          clear = false;
          break;
        }
        if (isPointBlockedByBody(tx, py, tz, playerRadius, blockers)) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      const neededTime = rushCfg.reactionAllowanceSeconds + accelTime + requiredClear / actualStrafeSpeed;
      if (neededTime > rushCfg.maxLockSeconds) continue;
      if (!best || neededTime < best.neededTime) {
        best = {
          side,
          escapeX: px + sx * requiredClear,
          escapeZ: pz + sz * requiredClear,
          requiredClear,
          neededTime,
          lockSeconds: Math.max(baseLockSeconds, neededTime),
        };
      }
    }
    return best;
  }

  function findFirstSlickOnSegment(
    startX: number,
    startZ: number,
    floorY: number,
    dirX: number,
    dirZ: number,
    maxDist: number,
  ): { patch: JanitorPatch; hitAlong: number } | null {
    let best: { patch: JanitorPatch; hitAlong: number } | null = null;
    const expand = zombie.type.radius;
    for (let i = 0; i < patches.length; i++) {
      const p = patches[i];
      if (Math.abs(p.position.y - floorY) > rushCfg.floorTolerance) continue;
      const rx = p.position.x - startX;
      const rz = p.position.z - startZ;
      const along = rx * dirX + rz * dirZ;
      const effR = p.radius + expand;
      if (along < -effR || along > maxDist + effR) continue;
      const perp = Math.abs(rx * (-dirZ) + rz * dirX);
      if (perp > effR) continue;
      const chord = Math.sqrt(Math.max(0, effR * effR - perp * perp));
      const hitAlong = Math.max(0.25, along - chord);
      if (hitAlong <= maxDist && (!best || hitAlong < best.hitAlong)) {
        best = { patch: p, hitAlong };
      }
    }
    return best;
  }

  function planRush(dirX: number, dirZ: number, { isFirst = false }: { isFirst?: boolean } = {}): JanitorCommittedPlan | null {
    const startX = zombie.position.x;
    const startZ = zombie.position.z;
    const floorY = zombie.position.y;
    const dy = Math.abs(player.position.y - floorY);
    if (dy > rushCfg.floorTolerance) return null;

    const toPlayerDist = Math.hypot(player.position.x - startX, player.position.z - startZ);
    if (toPlayerDist < rushCfg.minRange * 0.6 || toPlayerDist > rushCfg.maxRange + 1.5) return null;
    const desiredTravel = Math.min(rushCfg.maxTravelMeters, toPlayerDist + rushCfg.overshootMeters);

    // Step-validate wall clipping and floor support along segment (including potential skid).
    const maxCheck = Math.min(rushCfg.maxTravelMeters + rushCfg.skidMaxMeters, desiredTravel + rushCfg.skidMaxMeters);
    let maxClearDist = 0;
    const step = 0.25;
    for (let d = step; d <= maxCheck + 1e-4; d += step) {
      const cd = Math.min(d, maxCheck);
      const tx = startX + dirX * cd;
      const tz = startZ + dirZ * cd;
      probeVec.set(tx, floorY, tz);
      if (overlapsSolid(probeVec, zombie.type.radius, zombie.type.height, colliders, feel.movement.stepTolerance, 0.01)) break;
      if (supportedFloorHeightAt(tx, floorY, tz, colliders, 0.45) === null) break;
      maxClearDist = cd;
    }

    // Must be able to travel meaningfully (at least reach the player's committed distance or 2.2 m).
    const travelDist = Math.min(desiredTravel, maxClearDist);
    if (travelDist < Math.min(toPlayerDist * 0.85, 2.2) || travelDist < 1.6) return null;

    const baseLock = isFirst ? rushCfg.firstLockSeconds : rushCfg.lockSeconds;
    const escape = validateEscapeCorridor(startX, startZ, floorY, dirX, dirZ, rushCfg.halfWidth, baseLock);
    if (!escape) return null;

    // Predict slick contact & skid stop, verifying endpoint has supported space and shooting sightline from escape side.
    const slickHit = findFirstSlickOnSegment(startX, startZ, floorY, dirX, dirZ, travelDist);
    let totalEndDist = travelDist;
    let pinnedSlickId: number | null = null;
    if (slickHit) {
      const skidEnd = Math.min(maxClearDist, slickHit.hitAlong + rushCfg.skidMaxMeters);
      const endX = startX + dirX * skidEnd;
      const endZ = startZ + dirZ * skidEnd;
      const sightBlocked = raySegmentWallBlocked(escape.escapeX, escape.escapeZ, endX, endZ, floorY + 1.1, colliders);
      if (!sightBlocked) {
        totalEndDist = Math.max(travelDist, skidEnd);
        pinnedSlickId = slickHit.patch.id;
      }
    }

    return {
      id: ++attackId,
      startX,
      startZ,
      floorY,
      dirX,
      dirZ,
      travelDist,
      totalEndDist,
      halfWidth: rushCfg.halfWidth,
      mopReach: rushCfg.mopReach,
      pinnedSlickId,
      escapeSide: escape.side,
      escapeX: escape.escapeX,
      escapeZ: escape.escapeZ,
      lockSeconds: escape.lockSeconds,
      traveled: 0,
      skidTraveled: 0,
      skidTargetDist: 0,
      hitPlayer: false,
      isFirst,
    };
  }

  function syncLaneVisual(plan: JanitorCommittedPlan | null, locked: boolean): void {
    const startX = plan ? plan.startX : zombie.position.x;
    const startZ = plan ? plan.startZ : zombie.position.z;
    const floorY = plan ? plan.floorY : zombie.position.y;
    const dx = plan ? plan.dirX : rushDirX;
    const dz = plan ? plan.dirZ : rushDirZ;
    const rawDist = Math.hypot(player.position.x - startX, player.position.z - startZ);
    const len = plan
      ? (plan.totalEndDist + plan.mopReach)
      : Math.min(rushCfg.maxTravelMeters, rawDist + rushCfg.overshootMeters + rushCfg.mopReach);
    const width = rushCfg.halfWidth * 2;
    const yaw = Math.atan2(-dx, -dz);

    laneGroup.visible = true;
    laneGroup.position.set(
      startX + dx * (len * 0.5),
      floorY + wetCfg.surfaceOffset + 0.016,
      startZ + dz * (len * 0.5),
    );
    laneGroup.rotation.set(0, yaw, 0);

    laneFloor.scale.set(width, Math.max(1, len), 1);
    if (rushLaneTex) {
      rushLaneTex.repeat.set(1, Math.max(1, len / 2.2));
    }
    leftRail.scale.set(1, 1, Math.max(1, len));
    leftRail.position.set(-rushCfg.halfWidth, 0.035, 0);
    rightRail.scale.set(1, 1, Math.max(1, len));
    rightRail.position.set(rushCfg.halfWidth, 0.035, 0);
    endBumper.scale.set(width + 0.08, 1, 1);
    endBumper.position.set(0, 0.04, -len * 0.5);

    const baseHex = locked ? rushCfg.lockedColor : rushCfg.trackColor;
    laneFillMat.color.setHex(rushLaneTex ? (locked ? 0xfff8d6 : 0xffd07a) : baseHex);
    laneFillMat.opacity = rushLaneTex ? (locked ? 0.90 : 0.68) : (locked ? 0.42 : 0.24);
    railMat.color.setHex(baseHex);
    railMat.emissive.setHex(baseHex);
    railMat.opacity = locked ? 0.92 : 0.55;
    endBumperMat.color.setHex(locked ? rushCfg.borderColor : baseHex);
    endBumperMat.opacity = locked ? 0.92 : 0.55;

    // Highlight any Wet Floor Sign slick intersected by this rush lane so players see the bait setup!
    const baitedSlick = plan?.pinnedSlickId
      ? patches.find((p) => p.id === plan.pinnedSlickId)
      : findFirstSlickOnSegment(startX, startZ, floorY, dx, dz, len)?.patch;
    for (let i = 0; i < patches.length; i++) {
      patches[i].baited = Boolean(baitedSlick && patches[i].id === baitedSlick.id);
    }

    if (locked && plan?.isFirst) {
      safeExitMesh.visible = true;
      safeExitMesh.position.set(plan.escapeX, floorY + wetCfg.surfaceOffset + 0.02, plan.escapeZ);
    } else {
      safeExitMesh.visible = false;
    }
  }

  function syncSweepVisual(locked: boolean): void {
    sweepGroup.visible = true;
    sweepGroup.position.set(zombie.position.x, zombie.position.y + wetCfg.surfaceOffset + 0.02, zombie.position.z);
    sweepGroup.rotation.set(0, sweepYaw, 0);
    sweepMat.color.setHex(sweepArcTex ? (locked ? 0xffc6b8 : 0xffe4a8) : (locked ? sweepCfg.lockedColor : sweepCfg.trackColor));
    sweepMat.opacity = sweepArcTex ? (locked ? 0.88 : 0.62) : (locked ? 0.46 : 0.28);
    sweepRibMat.color.setHex(locked ? 0xffb3a7 : 0xffe8a3);
    sweepRibMat.opacity = locked ? 0.58 : 0.30;
  }

  function checkRushSegmentHit(
    prevX: number,
    prevZ: number,
    curX: number,
    curZ: number,
    plan: JanitorCommittedPlan,
    ctx: ZombieUpdateContext | null | undefined,
  ): void {
    if (plan.hitPlayer || ctx?.canAttack === false || player.reviveGrace) return;
    if (Math.abs(player.position.y - zombie.position.y) > 1.2) return;
    const px = player.position.x;
    const pz = player.position.z;
    // Project player onto the swept segment [prev, cur + mopReach]
    const ax = prevX;
    const az = prevZ;
    const bx = curX + plan.dirX * plan.mopReach;
    const bz = curZ + plan.dirZ * plan.mopReach;
    const d = distPointToSegXZ(px, pz, ax, az, bx, bz);
    if (d > plan.halfWidth) return;
    // Walls ALWAYS clip before damage (no hitting through thin walls).
    if (raySegmentWallBlocked(curX, curZ, px, pz, zombie.position.y + 0.9, colliders)) return;
    plan.hitPlayer = true;
    ctx?.onPlayerHit?.(rushCfg.damage, zombie);
  }

  function checkSlickContactDuringRush(prevX: number, prevZ: number, curX: number, curZ: number): number {
    const floorY = zombie.position.y;
    const expand = zombie.type.radius;
    for (let i = 0; i < patches.length; i++) {
      const p = patches[i];
      if (Math.abs(p.position.y - floorY) > rushCfg.floorTolerance) continue;
      const d = distPointToSegXZ(p.position.x, p.position.z, prevX, prevZ, curX, curZ);
      if (d <= p.radius + expand) return i;
    }
    return -1;
  }

  function abortRush(): void {
    abortsCount += 1;
    releaseSlickPin();
    releaseReservations();
    committedPlan = null;
    recoveryCause = 'abort';
    rushCooldown = rushCfg.cooldownSeconds * 0.5;
    zombie.velocity.x = zombie.velocity.z = 0;
    setAttackState('recovery', rushCfg.abortRecoverSeconds);
  }

  function enterDownState(): void {
    releaseSlickPin();
    releaseReservations();
    committedPlan = null;
    zombie.velocity.x = zombie.velocity.z = 0;
    const total = rushCfg.downFallSeconds + rushCfg.downStableSeconds + rushCfg.downGetUpSeconds;
    playCue('murrayFall');
    if (effects) {
      effects.splat(zombie.position.clone().setY(zombie.position.y + 0.35), UP, [0xffd23f, 0x56dff0, 0xffffff], 36);
    }
    setAttackState('down', total);
    // Instant wipeout crash damage chunk so baiting a slip visibly chunks his HP bar immediately!
    const crashChunk = zombie.maxHealth * (rushCfg.slipCrashFraction ?? 0);
    if (crashChunk > 0 && zombie.isAlive && !disposed) {
      zombie.takeHit({
        damage: crashChunk,
        part: 'body',
        source: 'hazard',
        weaponId: null,
        mechanic: true,
      });
    }
  }

  function enterBoundaryNext(): void {
    releaseSlickPin();
    releaseReservations();
    committedPlan = null;
    if (pendingPhase2 && phase < 2) {
      pendingPhase2 = false;
      phase = 2;
      zombie.enraged = true;
      if (effects && enrageCfg?.colors?.length) {
        effects.splat(zombie.position.clone().setY(zombie.position.y + 1.2), UP, enrageCfg.colors, 40);
      }
      onPhase?.('enrage');
      setAttackState('phaseShift', enrageCfg?.phaseShiftSeconds ?? 1.0);
      return;
    }
    if (tankState === 'ruptured') {
      tankState = 'refilling';
      playCue('murrayRefill');
      setAttackState('refill', tankCfg.refillSeconds);
      return;
    }
    setAttackState('approach', 0);
  }

  // --- Tank Hitbox & Damage Hooks --------------------------------------------

  function syncTankHitbox(baseY = zombie.position.y): void {
    const active = tankState === 'ready' && zombie.isAlive && zombie.state !== 'spawning';
    const idx = zombie.hitboxes.indexOf(tankHitbox);
    if (!active) {
      if (idx >= 0) zombie.hitboxes.splice(idx, 1);
      return;
    }
    computeJanitorTankWorldMatrix(zombie, baseY, tankToWorld);
    tankToLocal.copy(tankToWorld).invert();
    tankHitbox.box.copy(tankLocalBox).applyMatrix4(tankToWorld);
    if (idx < 0) zombie.hitboxes.push(tankHitbox);
  }

  function ruptureTank(triggerSource: string | undefined, triggerWeaponId: string | null | undefined): void {
    if (tankState !== 'ready' || !zombie.isAlive || disposed) return;
    // Single-fire latch BEFORE nested takeHit to prevent recursion.
    tankState = 'ruptured';
    tankHp = 0;
    syncTankHitbox();

    playCue('tankRupture');
    if (effects && tankCfg.burstColors?.length) {
      const burstAt = new THREE.Vector3().setFromMatrixPosition(tankToWorld);
      effects.splat(burstAt, UP, tankCfg.burstColors, tankCfg.burstCount ?? 52);
    }
    onPhase?.('tankRupture');

    const chunk = zombie.maxHealth * tankCfg.ruptureChunkFraction;
    if (chunk > 0) {
      zombie.takeHit({
        damage: chunk,
        part: 'body',
        source: triggerSource ?? 'gun',
        weaponId: triggerWeaponId ?? null,
        mechanic: true,
      });
    }
    if (!zombie.isAlive || disposed) return;
    // Tank burst spills a fresh Wet Floor Sign slick right beneath Murray, priming the next rush!
    if (tankCfg.ruptureSpawnsSlick) {
      const spot = findValidSlickSpot(zombie.position.x, zombie.position.y, zombie.position.z);
      if (spot) createSlickAt(spot.position, spot.radius);
    }
    // Brief upright stagger if popped outside an already-earned down/skid opening.
    if (attackState === 'approach' && (tankCfg.ruptureStaggerSeconds ?? 0) > 0) {
      recoveryCause = 'tankStagger';
      zombie.velocity.x = zombie.velocity.z = 0;
      setAttackState('recovery', tankCfg.ruptureStaggerSeconds);
      return;
    }
    syncPoseAndHud();
  }

  function applyDownBodyHitboxes(y: number): boolean {
    // Murray's authored sideways slip lies across his left hip rather than straight back.
    const downSide = zombie.janitorDownPose;
    if (!(downSide > 0)) return false;
    const p = zombie.position;
    const hb = zombie.type.hitbox;
    const sideSign = zombie.janitorFallSide;
    // Local -X in -Z facing frame is (-cos(yaw), sin(yaw)) in world XZ.
    const sx = -Math.cos(zombie.yaw) * sideSign;
    const sz = Math.sin(zombie.yaw) * sideSign;
    const tilt = downSide * (Math.PI * 0.46);
    const headMid = (hb.headBottom! + hb.headTop!) / 2;
    const headOut = headMid * Math.sin(tilt);
    const headY = headMid * Math.cos(tilt) + downSide * 0.22;
    zombie.hitboxes[0].box.min.set(p.x + sx * headOut - hb.headHalfSize!, y + Math.max(0.08, headY - hb.headHalfSize!), p.z + sz * headOut - hb.headHalfSize!);
    zombie.hitboxes[0].box.max.set(p.x + sx * headOut + hb.headHalfSize!, y + headY + hb.headHalfSize!, p.z + sz * headOut + hb.headHalfSize!);
    const reach = hb.bodyTop! * Math.sin(tilt);
    const bodyBottom = hb.bodyBottom ?? 0;
    zombie.hitboxes[1].box.min.set(p.x - hb.bodyHalfWidth! + Math.min(0, sx * reach), y + bodyBottom, p.z - hb.bodyHalfWidth! + Math.min(0, sz * reach));
    zombie.hitboxes[1].box.max.set(p.x + hb.bodyHalfWidth! + Math.max(0, sx * reach), y + Math.max(bodyBottom + hb.bodyHalfWidth! * 2.2, hb.bodyTop! * Math.cos(tilt) + downSide * 0.25), p.z + hb.bodyHalfWidth! + Math.max(0, sz * reach));
    return true;
  }

  zombie.janitorDownPose = 0;
  zombie.janitorFallSide = 1;
  zombie.overrideBodyHitboxes = applyDownBodyHitboxes;
  zombie.updateExtraHitboxes = syncTankHitbox;
  zombie.onBeforeHit = ({ damage, part, source, weaponId, point, direction, mechanic }) => {
    if (disposed || !zombie.isAlive) return null;
    // Mechanic damage (wipeout slip-crash or tank rupture chunk): no recursive tank hit, no self-amplification.
    if (mechanic) {
      return { damageMultiplier: 1, feedback: 'weakpoint' };
    }
    const downMul = isStableDown() ? rushCfg.downDamageMultiplier : 1;
    const isPrecisionSource = source === 'gun' || source === 'melee';
    const isTankHit = part === 'weakpoint' && tankState === 'ready' && isPrecisionSource;

    if (isTankHit) {
      if (effects && point && tankCfg.burstColors?.length) {
        effects.splat(point, UP, tankCfg.burstColors, 12);
      }
      // Greater of tank precision and down exposure, never their product.
      const localMul = Math.max(tankCfg.weakpointMultiplier, downMul);
      const preDownDamage = damage;
      return {
        damageMultiplier: localMul,
        feedback: downMul > 1 ? 'exposed' : 'weakpoint',
        onApplied: () => {
          if (disposed || !zombie.isAlive || tankState !== 'ready') return;
          tankHp -= preDownDamage;
          if (tankHp <= 0) ruptureTank(source, weaponId);
        },
      };
    }

    if (downMul > 1) {
      return { damageMultiplier: downMul, feedback: 'exposed' };
    }

    // Active frontal push-mop brace: deflects lazy frontal body spray (0.65x + grey 'guarded' hitmarker)
    // while keeping headshots (part === 'head') and flank/rear hits at full 1.0x!
    const mopBraced = attackState === 'approach' || attackState === 'rushTrack' || attackState === 'rushLocked' || attackState === 'rushing';
    if (guardCfg && mopBraced && part === 'body' && isPrecisionSource && direction) {
      const fx = -Math.sin(zombie.yaw);
      const fz = -Math.cos(zombie.yaw);
      const dLen = Math.hypot(direction.x, direction.z);
      if (dLen > 1e-4) {
        // Shot travels along `direction`; hitting Murray from the front means `-direction` aligns with Murray's forward.
        const frontDot = (-direction.x * fx + -direction.z * fz) / dLen;
        if (frontDot >= guardCfg.frontalCos) {
          if (effects && point && guardCfg.splashColors?.length) {
            effects.splat(point, UP, guardCfg.splashColors, 6);
          }
          return { damageMultiplier: guardCfg.bodyMultiplier, feedback: 'guarded' };
        }
      }
    }

    return null;
  };

  function checkHalfHealthQueue(): void {
    if (phase < 2 && !pendingPhase2 && zombie.isAlive && zombie.state !== 'spawning'
      && enrageCfg && zombie.health <= zombie.maxHealth * enrageCfg.threshold) {
      pendingPhase2 = true;
    }
  }

  function syncPoseAndHud(): void {
    const downPose = currentDownPose();
    zombie.janitorAttackState = attackState;
    zombie.janitorDownPose = downPose;
    zombie.janitorFallSide = 1;
    zombie.janitorDownExposed = isStableDown();
    zombie.janitorTankState = tankState;
    zombie.janitorTankRatio = tankState === 'refilling'
      ? Math.min(1, stateElapsed / Math.max(0.05, tankCfg.refillSeconds))
      : Math.max(0, tankHp / tankMaxHp);
    // Dampen hit-flinch during authored telegraphs & downed openings so shooting never erases Murray's silhouette.
    zombie.bossFlinchScale = zombie.controlled ? 0.12 : 0.45;
    zombie.janitorPoseState = {
      attackState,
      elapsed: stateElapsed,
      duration: stateDuration,
      recoveryCause,
      fallSide: 1,
      fallSeconds: rushCfg.downFallSeconds,
      getUpSeconds: rushCfg.downGetUpSeconds,
    };

    // Boss bar visual tone only (no instructional text above Murray's health bar).
    if (attackState === 'waveWindup' || attackState === 'waveActive' || groundWaves.list.length > 0) {
      zombie.bossBarState = { notice: '', tone: 'warn' };
    } else if (attackState === 'rushLocked' || attackState === 'rushing') {
      zombie.bossBarState = { notice: '', tone: 'warn' };
    } else if (attackState === 'skidding') {
      zombie.bossBarState = { notice: '', tone: 'warn' };
    } else if (isStableDown()) {
      zombie.bossBarState = { notice: '', tone: 'exposed' };
    } else if (attackState === 'rushTrack') {
      zombie.bossBarState = { notice: '', tone: 'warn' };
    } else if (attackState === 'sweepWindup' || attackState === 'sweeping') {
      zombie.bossBarState = { notice: '', tone: 'warn' };
    } else if (attackState === 'bucketWindup' || attackState === 'bucketFlight') {
      zombie.bossBarState = { notice: '', tone: 'warn' };
    } else if (attackState === 'refill') {
      zombie.bossBarState = { notice: '', tone: 'guard' };
    } else if (attackState === 'phaseShift') {
      zombie.bossBarState = { notice: '', tone: 'guard' };
    } else {
      zombie.bossBarState = { notice: '', tone: 'guard' };
    }
  }

  // --- Attack Selection in Approach ------------------------------------------

  function hasUsableSlickNearby(): boolean {
    const floorY = zombie.position.y;
    return patches.some((p) =>
      Math.abs(p.position.y - floorY) <= rushCfg.floorTolerance
      && Math.hypot(p.position.x - zombie.position.x, p.position.z - zombie.position.z) <= rushCfg.maxRange + 1.5,
    );
  }

  function trySelectAttack(): boolean {
    if (activeLob || groundWaves.list.length > 0) return false;

    // 1. Pending phase shift or tank refill at boundary
    if (pendingPhase2 && phase < 2) {
      enterBoundaryNext();
      return true;
    }
    if (tankState === 'ruptured') {
      enterBoundaryNext();
      return true;
    }

    const dx = player.position.x - zombie.position.x;
    const dz = player.position.z - zombie.position.z;
    const dist = Math.hypot(dx, dz);
    const dy = Math.abs(player.position.y - zombie.position.y);
    const lineClear = !zombie.wallBetween(player, colliders);

    // 2. Ready close sweep if player crowds Murray
    if (sweepCooldown <= 0 && dy <= sweepCfg.floorTolerance && dist <= sweepCfg.startRange && lineClear) {
      attackId += 1;
      sweepYaw = Math.atan2(-dx, -dz);
      sweepHitPlayer = false;
      zombie.velocity.x = zombie.velocity.z = 0;
      playCue('murraySweepWindup');
      setAttackState('sweepWindup', sweepCfg.windupSeconds);
      syncSweepVisual(false);
      return true;
    }

    // 3. Phase 2 standalone Suds Wave (gets a turn between rush cycles so it never starves)
    const waveWantsTurn = phase >= 2 && waveCooldown <= 0 && (rushesSinceWave >= 1 || dist < rushCfg.minRange);
    if (waveWantsTurn && tryStartWave(dist, dy)) return true;

    // 4. Bucket lob when no suitable usable slick exists (setup first!) or at longer range
    const needsSetupSlick = !hasUsableSlickNearby();
    if (bucketCooldown <= 0 && dy <= 0.6 && dist >= bucketCfg.minRange && dist <= bucketCfg.maxRange && lineClear
      && (needsSetupSlick || dist > rushCfg.maxRange)) {
      if (tryStartBucket(dx, dz, dist)) return true;
    }

    // 5. Rush if in range with clear line
    if (rushCooldown <= 0 && dy <= rushCfg.floorTolerance && dist >= rushCfg.minRange && dist <= rushCfg.maxRange && lineClear) {
      rushDirX = dx / Math.max(1e-4, dist);
      rushDirZ = dz / Math.max(1e-4, dist);
      zombie.velocity.x = zombie.velocity.z = 0;
      const trackDur = firstRushDone ? rushCfg.trackSeconds : rushCfg.firstTrackSeconds;
      playCue('mopWindup');
      setAttackState('rushTrack', trackDur);
      syncLaneVisual(null, false);
      return true;
    }

    // 6. Fallback Phase 2 wave if ready
    if (phase >= 2 && waveCooldown <= 0 && tryStartWave(dist, dy)) return true;

    return false;
  }

  function tryStartBucket(dx: number, dz: number, dist: number): boolean {
    // Place setup slicks cleanly in the lane between Murray and player (55% of distance), with modest lead.
    const vx = player.velocity?.x ?? 0;
    const vz = player.velocity?.z ?? 0;
    const idealDist = Math.min(dist, Math.max(bucketCfg.idealMinDist, Math.min(bucketCfg.idealMaxDist, dist * 0.56)));
    const nx = dx / Math.max(1e-4, dist);
    const nz = dz / Math.max(1e-4, dist);
    const tx = zombie.position.x + nx * idealDist + vx * bucketCfg.leadSeconds;
    const tz = zombie.position.z + nz * idealDist + vz * bucketCfg.leadSeconds;
    const valid = findValidSlickSpot(tx, player.position.y, tz)
      || findValidSlickSpot(player.position.x, player.position.y, player.position.z);
    if (!valid) {
      bucketCooldown = bucketCfg.retrySeconds;
      return false;
    }
    attackId += 1;
    // Fix landing point and full outer boundary + raised 0.20m skirt immediately on windup entry!
    const outerRing = new THREE.Mesh(lobOuterGeo, lobOuterMat);
    outerRing.name = 'janitorBucketRing';
    outerRing.userData.dynamic = true;
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.scale.set(valid.radius, valid.radius, 1);
    outerRing.position.set(valid.position.x, valid.position.y + wetCfg.surfaceOffset + 0.015, valid.position.z);

    const skirt = new THREE.Mesh(lobSkirtGeo, lobSkirtMat);
    skirt.name = 'janitorBucketSkirt';
    skirt.userData.dynamic = true;
    skirt.scale.set(valid.radius, 1, valid.radius);
    skirt.position.set(valid.position.x, valid.position.y + 0.045, valid.position.z);

    const fillDisk = new THREE.Mesh(unitFillGeo, lobFillMat);
    fillDisk.name = 'janitorBucketFill';
    fillDisk.userData.dynamic = true;
    fillDisk.rotation.x = -Math.PI / 2;
    fillDisk.scale.set(valid.radius * 0.15, valid.radius * 0.15, 1);
    fillDisk.position.set(valid.position.x, valid.position.y + wetCfg.surfaceOffset + 0.01, valid.position.z);

    fxGroup.add(outerRing, skirt, fillDisk);
    const windupDur = firstBucketDone ? bucketCfg.windupSeconds : bucketCfg.firstWindupSeconds;
    activeLob = {
      start: zombie.position.clone().setY(zombie.position.y + 1.85),
      target: valid.position,
      radius: valid.radius,
      age: 0,
      windupDuration: windupDur,
      flightDuration: bucketCfg.flightSeconds,
      launched: false,
      blob: null,
      outerRing,
      skirt,
      fillDisk,
    };
    zombie.velocity.x = zombie.velocity.z = 0;
    playCue('murrayBucketWindup');
    setAttackState('bucketWindup', windupDur);
    return true;
  }

  function tryStartWave(dist: number, dy: number): boolean {
    if (dy > sudsCfg.floorTolerance) { waveCooldown = sudsCfg.retrySeconds; return false; }
    if (dist < sudsCfg.minPlayerRange || dist > sudsCfg.maxRadius + 1.5) {
      waveCooldown = sudsCfg.retrySeconds;
      return false;
    }
    // Check player headroom for a real jump!
    if (!hasHeadroom(player.position, feel.player.radius, feel.crouch.height, sudsCfg.minHeadroom, colliders, feel.crouch.headroomMargin)) {
      waveCooldown = sudsCfg.retrySeconds;
      return false;
    }
    // Verify reaction + jump rise time from wave start radius.
    const jumpVel = player.stats?.jumpVelocity ?? feel.movement.jumpVelocity;
    const grav = feel.movement.gravity;
    const disc = jumpVel * jumpVel - 2 * grav * sudsCfg.jumpClearanceY;
    if (disc <= 0) { waveCooldown = sudsCfg.retrySeconds; return false; }
    const riseTime = (jumpVel - Math.sqrt(disc)) / grav;
    const travelTime = Math.max(0, (dist - sudsCfg.startRadius) / sudsCfg.speed);
    if (sudsCfg.windupSeconds + travelTime < rushCfg.reactionAllowanceSeconds + riseTime) {
      waveCooldown = sudsCfg.retrySeconds;
      return false;
    }
    // Coordinate critical action in Overtime.
    if (coord && !coord.requestCritical(zombie, { kind: 'wave', duration: sudsCfg.windupSeconds + sudsCfg.maxRadius / sudsCfg.speed + 0.5 })) {
      waveCooldown = 0.25;
      return false;
    }
    attackId += 1;
    rushesSinceWave = 0;
    zombie.velocity.x = zombie.velocity.z = 0;
    coord?.setSpawnZones(zombie, [{
      kind: 'circle', x: player.position.x, z: player.position.z, radius: 2.6, floorY: player.position.y,
    }], sudsCfg.windupSeconds + 1.5);
    wavePrepMesh.visible = true;
    wavePrepMesh.position.set(zombie.position.x, zombie.position.y + 0.16, zombie.position.z);
    playCue('sudsWaveWindup');
    setAttackState('waveWindup', sudsCfg.windupSeconds);
    return true;
  }

  // --- Authoritative Fixed-Tick Control --------------------------------------

  zombie.control = (dt, ctx) => {
    if (disposed || !zombie.isAlive) return false;
    checkHalfHealthQueue();

    // Tick cooldowns during active combat (never bypasses recovery or overlaps attacks).
    bucketCooldown = Math.max(0, bucketCooldown - dt);
    rushCooldown = Math.max(0, rushCooldown - dt);
    sweepCooldown = Math.max(0, sweepCooldown - dt);
    if (phase >= 2) waveCooldown = Math.max(0, waveCooldown - dt);

    if (attackState === 'approach') {
      if (ctx?.canAttack !== false && trySelectAttack()) {
        return true;
      }
      syncPoseAndHud();
      return false; // Let normal flow-field navigation run
    }

    stateElapsed += dt;

    if (attackState === 'bucketWindup') {
      zombie.standStill(dt, ctx);
      if (activeLob) {
        zombie.faceToward(activeLob.target, dt * 2.5);
        activeLob.start.set(zombie.position.x, zombie.position.y + 1.85, zombie.position.z);
        const total = activeLob.windupDuration + activeLob.flightDuration;
        const fillT = Math.min(1, stateElapsed / Math.max(0.05, total));
        const s = activeLob.radius * (0.15 + 0.85 * fillT);
        activeLob.fillDisk.scale.set(s, s, 1);
        for (let i = 0; i < lobArcBeads.length; i++) {
          const bt = (i + 1) / (lobArcBeads.length + 1);
          const bead = lobArcBeads[i];
          bead.visible = true;
          bead.position.lerpVectors(activeLob.start, activeLob.target, bt);
          bead.position.y += 4 * bucketCfg.arcHeight * bt * (1 - bt);
        }
      }
      if (stateElapsed >= stateDuration - 1e-9) {
        if (activeLob) {
          activeLob.launched = true;
          activeLob.start.set(zombie.position.x, zombie.position.y + 1.85, zombie.position.z);
          activeLob.blob = createLobSplashCluster();
          activeLob.blob.position.copy(activeLob.start);
          fxGroup.add(activeLob.blob);
          playCue('murrayBucket');
        }
        firstBucketDone = true;
        setAttackState('bucketFlight', bucketCfg.flightSeconds);
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'bucketFlight') {
      zombie.standStill(dt, ctx);
      if (activeLob) {
        activeLob.age += dt;
        const t = Math.min(1, activeLob.age / Math.max(0.05, activeLob.flightDuration));
        if (activeLob.blob) {
          activeLob.blob.position.lerpVectors(activeLob.start, activeLob.target, t);
          activeLob.blob.position.y += 4 * bucketCfg.arcHeight * t * (1 - t);
          activeLob.blob.rotation.x += dt * 7.5;
          activeLob.blob.rotation.z += dt * 5.2;
        }
        const total = activeLob.windupDuration + activeLob.flightDuration;
        const fillT = Math.min(1, (activeLob.windupDuration + activeLob.age) / Math.max(0.05, total));
        const s = activeLob.radius * (0.15 + 0.85 * fillT);
        activeLob.fillDisk.scale.set(s, s, 1);
        if (t >= 1) {
          const target = activeLob.target.clone();
          const radius = activeLob.radius;
          clearActiveLob();
          createSlickAt(target, radius);
          effects?.splat(target.clone().setY(target.y + 0.15), UP, bucketCfg.splashColors, bucketCfg.splashCount);
          bucketCooldown = phase >= 2 ? bucketCfg.phase2CooldownSeconds : bucketCfg.cooldownSeconds;
          recoveryCause = 'bucket';
          setAttackState('recovery', bucketCfg.followThroughSeconds);
        }
      } else {
        recoveryCause = 'bucket';
        setAttackState('recovery', bucketCfg.followThroughSeconds);
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'rushTrack') {
      zombie.standStill(dt, ctx);
      const dx = player.position.x - zombie.position.x;
      const dz = player.position.z - zombie.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) {
        const targetYaw = Math.atan2(-dx, -dz);
        const curYaw = Math.atan2(-rushDirX, -rushDirZ);
        let diff = Math.atan2(Math.sin(targetYaw - curYaw), Math.cos(targetYaw - curYaw));
        const maxTurn = rushCfg.trackTurnRate * dt;
        diff = Math.max(-maxTurn, Math.min(maxTurn, diff));
        const nextYaw = curYaw + diff;
        rushDirX = -Math.sin(nextYaw);
        rushDirZ = -Math.cos(nextYaw);
        zombie.yaw = nextYaw;
      }
      syncLaneVisual(null, false);
      if (stateElapsed >= stateDuration - 1e-9) {
        const plan = planRush(rushDirX, rushDirZ, { isFirst: !firstRushDone });
        if (!plan) {
          rushCooldown = rushCfg.retrySeconds;
          setAttackState('approach', 0);
          return true;
        }
        const totalDur = plan.lockSeconds + plan.totalEndDist / rushCfg.speed + rushCfg.skidMaxSeconds + 0.4;
        if (coord && !coord.requestCritical(zombie, { kind: 'rush', duration: totalDur })) {
          rushCooldown = 0.25;
          setAttackState('approach', 0);
          return true;
        }
        committedPlan = plan;
        // Pin intersected slick so it survives through the committed encounter and cannot be evicted.
        if (plan.pinnedSlickId) {
          const patch = patches.find((p) => p.id === plan.pinnedSlickId);
          if (patch) {
            patch.pinnedBy = plan.id;
            patch.remaining = Math.max(patch.remaining, plan.lockSeconds + plan.travelDist / rushCfg.speed + wetCfg.pinAllowanceSeconds);
          }
        }
        // Reserve attack envelope + validated escape corridor against spawns/backups/rescues.
        coord?.setSpawnZones(zombie, [
          {
            kind: 'capsule',
            ax: plan.startX,
            az: plan.startZ,
            bx: plan.startX + plan.dirX * (plan.totalEndDist + plan.mopReach),
            bz: plan.startZ + plan.dirZ * (plan.totalEndDist + plan.mopReach),
            radius: plan.halfWidth + 0.9,
            floorY: plan.floorY,
          },
          {
            kind: 'capsule',
            ax: player.position.x,
            az: player.position.z,
            bx: plan.escapeX,
            bz: plan.escapeZ,
            radius: feel.player.radius + 1.1,
            floorY: plan.floorY,
          },
        ], totalDur);
        playCue('murrayLock');
        setAttackState('rushLocked', plan.lockSeconds);
        syncLaneVisual(plan, true);
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'rushLocked') {
      zombie.standStill(dt, ctx);
      // Direction, length, footprint, and endpoint remain 100% frozen!
      if (committedPlan) {
        zombie.yaw = Math.atan2(-committedPlan.dirX, -committedPlan.dirZ);
        syncLaneVisual(committedPlan, true);
      }
      if (stateElapsed >= stateDuration - 1e-9) {
        if (!committedPlan) {
          abortRush();
          return true;
        }
        // Revalidate escape safety before launch: if a new body sealed the sole exit, visibly abort!
        const recheck = validateEscapeCorridor(
          committedPlan.startX, committedPlan.startZ, committedPlan.floorY,
          committedPlan.dirX, committedPlan.dirZ, committedPlan.halfWidth, 0,
        );
        if (!recheck) {
          abortRush();
          return true;
        }
        firstRushDone = true;
        rushesSinceWave += 1;
        setAttackState('rushing', Math.max(0.1, committedPlan.travelDist / rushCfg.speed + 0.5));
        syncLaneVisual(committedPlan, true);
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'rushing') {
      if (!committedPlan) { enterBoundaryNext(); return true; }
      const plan = committedPlan;
      const speed = rushCfg.speed * zombie.slowFraction;
      const remaining = Math.max(0, plan.travelDist - plan.traveled);
      const stepSpeed = Math.min(speed, remaining / Math.max(1e-4, dt));
      const prevX = zombie.position.x;
      const prevZ = zombie.position.z;
      zombie.velocity.x = plan.dirX * stepSpeed;
      zombie.velocity.z = plan.dirZ * stepSpeed;
      zombie.velocity.y = Math.max(zombie.velocity.y - feel.movement.gravity * dt, -feel.movement.maxFallSpeed);
      moveAndCollide(zombie.position, zombie.velocity, dt, zombie.type.radius, zombie.type.height, colliders, feel.movement.stepTolerance);
      const moved = Math.hypot(zombie.position.x - prevX, zombie.position.z - prevZ);
      plan.traveled += moved;
      zombie.yaw = Math.atan2(-plan.dirX, -plan.dirZ);
      syncLaneVisual(plan, true);

      // Swept player collision (walls clip before damage; one hit max across rush & skid).
      checkRushSegmentHit(prevX, prevZ, zombie.position.x, zombie.position.z, plan, ctx);

      // Swept slick intersection against Murray-owned same-floor slicks!
      const hitPatchIdx = checkSlickContactDuringRush(prevX, prevZ, zombie.position.x, zombie.position.z);
      if (hitPatchIdx >= 0) {
        removePatchAt(hitPatchIdx, true, { x: plan.dirX, z: plan.dirZ });
        releaseSlickPin(plan.pinnedSlickId);
        plan.skidTraveled = 0;
        plan.skidTargetDist = Math.min(rushCfg.skidMaxMeters, Math.max(0.25, plan.totalEndDist - plan.traveled));
        playCue('murraySkid');
        setAttackState('skidding', rushCfg.skidMaxSeconds);
        syncLaneVisual(plan, true);
        return true;
      }

      const blocked = moved < stepSpeed * dt * 0.35;
      if (plan.traveled >= plan.travelDist - 0.02 || blocked) {
        releaseSlickPin(plan.pinnedSlickId);
        releaseReservations();
        committedPlan = null;
        zombie.velocity.x = zombie.velocity.z = 0;
        recoveryCause = 'dry';
        rushCooldown = rushCfg.cooldownSeconds;
        setAttackState('recovery', rushCfg.dryRecoverSeconds);
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'skidding') {
      if (!committedPlan) { enterDownState(); return true; }
      const plan = committedPlan;
      const frac = Math.min(1, stateElapsed / Math.max(0.01, stateDuration));
      const decelSpeed = rushCfg.speed * (1 - frac) * 0.72 * zombie.slowFraction;
      const remaining = Math.max(0, plan.skidTargetDist - plan.skidTraveled);
      const stepSpeed = Math.min(decelSpeed, remaining / Math.max(1e-4, dt));
      const prevX = zombie.position.x;
      const prevZ = zombie.position.z;
      zombie.velocity.x = plan.dirX * stepSpeed;
      zombie.velocity.z = plan.dirZ * stepSpeed;
      zombie.velocity.y = Math.max(zombie.velocity.y - feel.movement.gravity * dt, -feel.movement.maxFallSpeed);
      moveAndCollide(zombie.position, zombie.velocity, dt, zombie.type.radius, zombie.type.height, colliders, feel.movement.stepTolerance);
      const moved = Math.hypot(zombie.position.x - prevX, zombie.position.z - prevZ);
      plan.skidTraveled += moved;
      zombie.yaw = Math.atan2(-plan.dirX, -plan.dirZ);
      syncLaneVisual(plan, true);

      // Skid remains dangerous until the fall visibly begins.
      checkRushSegmentHit(prevX, prevZ, zombie.position.x, zombie.position.z, plan, ctx);

      const blocked = stepSpeed > 0.2 && moved < stepSpeed * dt * 0.25;
      if (stateElapsed >= stateDuration - 1e-9 || plan.skidTraveled >= plan.skidTargetDist - 0.02 || blocked) {
        rushCooldown = rushCfg.cooldownSeconds;
        enterDownState();
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'down') {
      zombie.standStill(dt, ctx);
      // No contact attack, no steering, cannot be cut short by phase shift or tank break!
      if (stateElapsed >= stateDuration - 1e-9) {
        enterBoundaryNext();
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'sweepWindup') {
      zombie.standStill(dt, ctx);
      const locked = (stateDuration - stateElapsed) <= sweepCfg.lockFinalSeconds;
      if (!locked) {
        const dx = player.position.x - zombie.position.x;
        const dz = player.position.z - zombie.position.z;
        if (Math.hypot(dx, dz) > 1e-4) {
          sweepYaw = Math.atan2(-dx, -dz);
          zombie.yaw = sweepYaw;
        }
      } else {
        zombie.yaw = sweepYaw;
      }
      syncSweepVisual(locked);
      if (stateElapsed >= stateDuration - 1e-9) {
        playCue('murraySweep');
        setAttackState('sweeping', sweepCfg.activeSeconds);
        syncSweepVisual(true);
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'sweeping') {
      zombie.standStill(dt, ctx);
      zombie.yaw = sweepYaw;
      syncSweepVisual(true);
      if (!sweepHitPlayer && ctx?.canAttack !== false && !player.reviveGrace) {
        const dx = player.position.x - zombie.position.x;
        const dz = player.position.z - zombie.position.z;
        const dist = Math.hypot(dx, dz);
        const dy = Math.abs(player.position.y - zombie.position.y);
        if (dist <= sweepCfg.reach + feel.player.radius * 0.5 && dy <= sweepCfg.floorTolerance) {
          const fx = -Math.sin(sweepYaw);
          const fz = -Math.cos(sweepYaw);
          const dot = dist > 1e-4 ? (dx * fx + dz * fz) / dist : 1;
          const halfArcCos = Math.cos(((sweepCfg.arcDegrees * 0.5) * Math.PI) / 180);
          if (dot >= halfArcCos && !raySegmentWallBlocked(zombie.position.x, zombie.position.z, player.position.x, player.position.z, zombie.position.y + 0.9, colliders)) {
            sweepHitPlayer = true;
            ctx?.onPlayerHit?.(sweepCfg.damage, zombie);
          }
        }
      }
      if (stateElapsed >= stateDuration - 1e-9) {
        sweepCooldown = sweepCfg.cooldownSeconds;
        recoveryCause = 'sweep';
        setAttackState('recovery', sweepCfg.recoverSeconds);
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'waveWindup') {
      zombie.standStill(dt, ctx);
      zombie.faceToward(player.position, dt * 1.5);
      const t = Math.min(1, stateElapsed / Math.max(0.05, stateDuration));
      wavePrepMesh.visible = true;
      wavePrepMesh.position.set(zombie.position.x, zombie.position.y + 0.16, zombie.position.z);
      const s = 0.55 + 0.65 * t;
      wavePrepMesh.scale.set(s, 0.7 + 0.7 * t, s);
      if (stateElapsed >= stateDuration - 1e-9) {
        wavePrepMesh.visible = false;
        groundWaves.spawn({
          x: zombie.position.x,
          y: zombie.position.y,
          z: zombie.position.z,
          startRadius: sudsCfg.startRadius,
          maxRadius: sudsCfg.maxRadius,
          speed: sudsCfg.speed,
          ringWidth: sudsCfg.ringWidth,
          crestHeight: sudsCfg.crestHeight ?? 0.40,
          jumpClearanceY: sudsCfg.jumpClearanceY,
          damage: sudsCfg.damage,
          color: sudsCfg.color,
          rimColor: sudsCfg.rimColor,
          soundName: sudsCfg.soundName,
          source: zombie,
          clipped: true,
          sectors: sudsCfg.sectors,
          floorTolerance: sudsCfg.floorTolerance,
          waveColliders: colliders,
          wallTexture: sudsWaveTex,
        });
        setAttackState('waveActive', sudsCfg.maxRadius / sudsCfg.speed + 1.0);
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'waveActive') {
      zombie.standStill(dt, ctx);
      if (groundWaves.list.length === 0 || stateElapsed >= stateDuration) {
        releaseReservations();
        waveCooldown = sudsCfg.cooldownSeconds;
        recoveryCause = 'wave';
        setAttackState('recovery', sudsCfg.recoverSeconds);
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'recovery') {
      zombie.standStill(dt, ctx);
      // Dry recovery: never rotates toward player so the shoulder/back tank stays accessible!
      if (stateElapsed >= stateDuration - 1e-9) {
        enterBoundaryNext();
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'refill') {
      zombie.standStill(dt, ctx);
      if (stateElapsed >= stateDuration - 1e-9) {
        tankState = 'ready';
        tankHp = tankMaxHp;
        syncTankHitbox();
        enterBoundaryNext();
      }
      syncPoseAndHud();
      return true;
    }

    if (attackState === 'phaseShift') {
      zombie.standStill(dt, ctx);
      if (stateElapsed >= stateDuration - 1e-9) {
        enterBoundaryNext();
      }
      syncPoseAndHud();
      return true;
    }

    return false;
  };

  function updateActiveEffects(dt: number): void {
    fxClock += dt;
    if (rushLaneTex && (attackState === 'rushTrack' || attackState === 'rushing')) {
      rushLaneTex.offset.y = (rushLaneTex.offset.y - dt * (attackState === 'rushing' ? 2.8 : 1.35)) % 1;
    }
    if (sudsWaveTex && attackState === 'waveWindup') {
      sudsWaveTex.offset.x = (sudsWaveTex.offset.x + dt * 0.5) % 1;
    }
    for (let i = patches.length - 1; i >= 0; i--) {
      const p = patches[i];
      p.remaining -= dt;
      if (p.cone) {
        if (p.baited) {
          p.cone.position.y = p.position.y + Math.abs(Math.sin(fxClock * 11)) * 0.14;
          p.cone.rotation.z = Math.sin(fxClock * 16) * 0.16;
          if (p.halo) p.halo.visible = true;
        } else {
          p.cone.position.y = p.position.y;
          p.cone.rotation.z = 0;
          if (p.halo) p.halo.visible = false;
        }
      }
      if (p.remaining > 0) continue;
      if (p.pinnedBy !== null) {
        p.remaining = 0.05; // Pinned slick survives until rush finishes or releases pin
        continue;
      }
      removePatchAt(i, false);
    }
    for (let i = flyingCones.length - 1; i >= 0; i--) {
      const fc = flyingCones[i];
      fc.age += dt;
      fc.vy -= feel.movement.gravity * dt;
      fc.cone.position.x += fc.vx * dt;
      fc.cone.position.y += fc.vy * dt;
      fc.cone.position.z += fc.vz * dt;
      fc.cone.rotation.x += fc.rotSpeed * dt;
      fc.cone.rotation.z += fc.rotSpeed * 0.7 * dt;
      if (fc.age >= fc.maxAge) {
        fc.cone.removeFromParent();
        flyingCones.splice(i, 1);
      }
    }
    groundWaves.update(dt);
    updateSurfaceSpeed();
  }

  function debugSnapshot(): JanitorDebugSnapshot {
    return {
      attackState,
      attackId,
      phase,
      pendingPhase2,
      stateElapsed,
      stateDuration,
      recoveryCause,
      tankState,
      tankHp,
      tankMaxHp,
      abortsCount,
      lockedPlan: committedPlan ? { ...committedPlan } : null,
      slicks: patches.map((p) => ({
        id: p.id,
        x: p.position.x,
        y: p.position.y,
        z: p.position.z,
        radius: p.radius,
        remaining: p.remaining,
        pinnedBy: p.pinnedBy,
      })),
      hasActiveLob: Boolean(activeLob),
      activeWaves: groundWaves.list.length,
      reservationOwner: coord?.activeCriticals.find((c) => c.owner === zombie)?.kind ?? null,
    };
  }

  zombie.janitorDebug = debugSnapshot;
  syncPoseAndHud();
  syncTankHitbox();

  return {
    get surfaceSpeed() { return surfaceSpeed; },
    get patches() { return patches; },
    get flyingLobs() { return activeLob ? [activeLob] : []; },
    get groundWaves() { return groundWaves.list; },
    get attackState() { return attackState; },
    get phase() { return phase; },
    get tankState() { return tankState; },
    get tankHp() { return tankHp; },
    debugSnapshot,
    updateActiveEffects,
    update(dt: number): number {
      if (disposed) return 1;
      updateActiveEffects(dt);
      checkHalfHealthQueue();
      syncTankHitbox();
      syncPoseAndHud();
      return surfaceSpeed;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      releaseSlickPin();
      releaseReservations();
      clearActiveLob();
      committedPlan = null;
      zombie.control = null;
      zombie.controlled = false;
      zombie.skipGenericMelee = false;
      zombie.onBeforeHit = null;
      zombie.overrideBodyHitboxes = null;
      zombie.updateExtraHitboxes = null;
      zombie.bossBarState = null;
      zombie.janitorAttackState = null;
      zombie.janitorPoseState = null;
      zombie.janitorDownPose = 0;
      zombie.janitorDownExposed = false;
      zombie.janitorTankState = null;
      zombie.janitorDebug = null;
      zombie.bossFlinchScale = null;
      zombie.enraged = false;
      const idx = zombie.hitboxes.indexOf(tankHitbox);
      if (idx >= 0) zombie.hitboxes.splice(idx, 1);
      for (let i = flyingCones.length - 1; i >= 0; i--) {
        flyingCones[i].cone.removeFromParent();
      }
      flyingCones.length = 0;
      groundWaves.dispose();
      fxGroup.removeFromParent();
      group.removeFromParent();
      unitFillGeo.dispose();
      unitRimGeo.dispose();
      patchFillMat.dispose();
      patchRimMat.dispose();
      puddleBubbleGeo.dispose();
      puddleBubbleMat.dispose();
      conePanelGeo.dispose();
      coneHingeGeo.dispose();
      coneHaloGeo.dispose();
      coneYellowMat.dispose();
      coneSignFaceMat.dispose();
      coneHaloMat.dispose();
      lobSphereGeo.dispose();
      lobPuffGeo.dispose();
      lobSphereMat.dispose();
      lobFoamMat.dispose();
      lobOuterGeo.dispose();
      lobSkirtGeo.dispose();
      lobOuterMat.dispose();
      lobSkirtMat.dispose();
      lobFillMat.dispose();
      lobArcBeadGeo.dispose();
      lobArcBeadMat.dispose();
      laneFillGeo.dispose();
      laneFillMat.dispose();
      railGeo.dispose();
      railMat.dispose();
      endBumperGeo.dispose();
      endBumperMat.dispose();
      safeExitGeo.dispose();
      safeExitMat.dispose();
      sweepGeo.dispose();
      sweepMat.dispose();
      sweepRibGeo.dispose();
      sweepRibMat.dispose();
      wavePrepGeo.dispose();
      wavePrepMat.dispose();
      puddleTex?.dispose();
      signTex?.dispose();
      rushLaneTex?.dispose();
      landingRingTex?.dispose();
      sweepArcTex?.dispose();
      sudsWaveTex?.dispose();
      patches.length = 0;
      surfaceSpeed = 1;
    },
  };
}
