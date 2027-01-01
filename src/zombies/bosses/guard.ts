// =============================================================================
// OFFICER DOUG KETTLE (Loss Prevention)
// Precision counter-play & gear-sabotage boss:
//  - Overcharged Taser Interrupt: 0.90 s cyan laser windup exposes a shootable
//    Taser Capacitor on his baton -> short-circuits for a 10% HP chunk + 2.4 s
//    electrocuted stun (1.6x damage taken).
//  - Diegetic Lockdown: spinning red/blue shoulder radio strobe + Boss Rush
//    EAS Security Pylon; shoot the radio, smash the pylon, or land 3 headshots
//    to shatter Lockdown (12% HP chunk + 2.2 s stagger + lifts shutters/machines).
//  - Whistle-telegraphed Baton Lunge with scrolling security-stripe corridor.
//  - Knockable peaked cap & aviators on headshots; zero boss-bar hint text.
// =============================================================================

import * as THREE from 'three';
import { feel } from '../../config/feel.ts';
import { overlapsSolid } from '../../world/collision.ts';
import type { GuardBossConfig } from '../../config/bosses.ts';
import type { BossBehavior, BossBehaviorOptions, BossDirectorMap } from '../../game/bossDirector.ts';
import type { ColliderList } from '../../player/vault.ts';
import { createBossEnrage } from './enrage.ts';
import { createEasPylonTexture, createLungeLaneTexture } from './guardArt.js';
import { computeGuardUpperPartMatrix, buildGuardHeadgear } from './guardModel.js';
import type { Zombie, ZombieHitbox } from '../zombie.ts';
import type { ZombieManagerPlayer } from '../zombieManager.ts';

interface GuardBarrier {
  readonly collider: THREE.Box3;
  open(): void;
  close(): void;
}

interface GuardBarrierDoor {
  readonly isOpen: boolean;
  readonly barrier: GuardBarrier;
}

interface GuardMap extends BossDirectorMap {
  barriersAround(point: { x: number; y: number; z: number }): GuardBarrierDoor[];
}

interface GuardPlayer extends ZombieManagerPlayer {
  type?: { radius?: number; height?: number };
}

interface GuardOccupant {
  position: THREE.Vector3;
  height?: number;
  type?: { radius?: number; height?: number };
}

interface GuardZombie extends Zombie {
  type: GuardBossConfig;
  enraged: boolean;
  bossFlinchScale: number | null;
  guardPoseState: string | null;
  guardLockdownActive: boolean;
  guardRadioBroken: boolean;
  guardExposed: boolean;
  guardHatPopped: boolean;
  guardTaserProgress: number;
}

interface GuardHitbox extends ZombieHitbox {
  kind: 'capacitor' | 'radio' | 'pylon';
}

type GuardPhase = 'chasing' | 'alarm' | 'lockdown';
type GuardStunState = 'shortCircuit' | 'sabotageStun' | null;

interface ActivePylon {
  group: THREE.Group;
  ring: THREE.Mesh;
  beacon: THREE.Mesh;
  rotor: THREE.Group;
  position: THREE.Vector3;
  hp: number;
  maxHp: number;
}

interface FlyingHat {
  group: THREE.Group;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  materials: THREE.Material[];
}

interface GuardBolt {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  remaining: number;
  mesh: THREE.Group;
}

interface GuardModelApi {
  computeGuardUpperPartMatrix(zombie: GuardZombie, baseY: number, offset: readonly number[], outWorld: THREE.Matrix4): THREE.Matrix4;
  buildGuardHeadgear(options?: { materials?: THREE.Material[] | null }): THREE.Group;
}

const guardModel: GuardModelApi = {
  computeGuardUpperPartMatrix,
  buildGuardHeadgear,
};

/** The behaviour handle returned by createGuardBehavior. */
export interface GuardBehavior extends BossBehavior {
  readonly surfaceSpeed: number;
  readonly bolts: GuardBolt[];
  readonly pylon: ActivePylon | null;
  readonly stunState: GuardStunState;
  readonly taserWindup: number;
  readonly capacitorHitbox: GuardHitbox;
  readonly radioHitbox: GuardHitbox;
  readonly pylonHitbox: GuardHitbox;
}

const UP = new THREE.Vector3(0, 1, 0);
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();

export function createGuardBehavior(options: BossBehaviorOptions): GuardBehavior {
  const { scene, colliders, zombies, rounds, events, effects, sound, soundStage = null, state, onPhase, getRules = null, coord } = options;
  const zombie = options.zombie as GuardZombie;
  const map = options.map as GuardMap;
  const player = options.player as GuardPlayer;
  const cfg = zombie.type.lockdown;
  const shot = zombie.type.taserShot;
  const interruptCfg = shot?.interrupt ?? null;
  const hatPopCfg = zombie.type.hatPop ?? { headshots: 2 };
  const enrage = createBossEnrage({ zombie, effects, sound, onPhase, getRules });

  function playCue(name: string, position: THREE.Vector3 | null = null): void {
    if (!name) return;
    if (soundStage) {
      soundStage.play(name, position
        ? { position, def: { profile: 'boss', maxDistance: 42 } }
        : { emitter: zombie, def: { profile: 'boss', maxDistance: 42 } });
    } else {
      sound?.play?.(name);
    }
  }

  let disposed = false;

  // Dynamic FX group (marked dynamic for static batching safety)
  const fxGroup = new THREE.Group();
  fxGroup.name = 'guardFx';
  fxGroup.userData.dynamic = true;
  scene?.add(fxGroup);

  const boltGroup = new THREE.Group();
  boltGroup.name = 'guardTaserBolts';
  boltGroup.userData.dynamic = true;
  scene?.add(boltGroup);

  const boltGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.05, 8);
  boltGeo.rotateX(Math.PI / 2);
  const boltMat = new THREE.MeshBasicMaterial({ color: shot?.color ?? 0x8ef7ff, toneMapped: false });
  const boltCoreGeo = new THREE.CylinderGeometry(0.024, 0.024, 1.12, 6);
  boltCoreGeo.rotateX(Math.PI / 2);
  const boltCoreMat = new THREE.MeshBasicMaterial({ color: shot?.coreColor ?? 0xffffff, toneMapped: false });
  const bolts: GuardBolt[] = [];

  // Overcharged Taser laser sightline + target lock ring
  const laserGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 6);
  laserGeo.rotateX(Math.PI / 2);
  const laserMat = new THREE.MeshBasicMaterial({
    color: 0x8ef7ff, opacity: 0.72, transparent: true, depthWrite: false, toneMapped: false,
  });
  const laserBeam = new THREE.Mesh(laserGeo, laserMat);
  laserBeam.name = 'guardTaserLaser';
  laserBeam.visible = false;
  fxGroup.add(laserBeam);

  // Security-stripe Baton Lunge corridor telegraph
  const lungeLaneTex: THREE.Texture | null = createLungeLaneTexture();
  const laneGeo = new THREE.PlaneGeometry(1, 1);
  const laneMat = new THREE.MeshBasicMaterial({
    color: lungeLaneTex ? 0xffffff : 0x3ea8ff,
    map: lungeLaneTex ?? null,
    opacity: lungeLaneTex ? 0.82 : 0.32,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const laneMesh = new THREE.Mesh(laneGeo, laneMat);
  laneMesh.name = 'guardLungeLane';
  laneMesh.rotation.x = -Math.PI / 2;
  laneMesh.visible = false;
  fxGroup.add(laneMesh);

  // Boss Rush EAS Theft-Detector Security Pylon visuals
  const pylonTex: THREE.Texture | null = createEasPylonTexture();
  const pylonCfg = cfg.pylon ?? { healthFraction: 0.05, height: 1.55, width: 0.42, depth: 0.22, pulseRadius: 4.5 };
  const pylonBodyGeo = new THREE.BoxGeometry(pylonCfg.width, pylonCfg.height, pylonCfg.depth);
  const pylonSideMat = new THREE.MeshStandardMaterial({ color: 0xd0d6e0, roughness: 0.45 });
  const pylonFaceMat = new THREE.MeshStandardMaterial({
    color: pylonTex ? 0xffffff : 0xe4e8ee, map: pylonTex ?? null, roughness: 0.38,
  });
  const pylonMats = [pylonSideMat, pylonSideMat, pylonSideMat, pylonSideMat, pylonFaceMat, pylonFaceMat];
  const pylonBeaconGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.16, 10);
  const pylonBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xff3b4d, emissive: 0xff2238, emissiveIntensity: 1.4, roughness: 0.2,
  });
  const pylonRingGeo = new THREE.RingGeometry(0.86, 1.0, 28);
  const pylonRingMat = new THREE.MeshBasicMaterial({
    color: 0xff4d5a, opacity: 0.55, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const pylonConeGeo = new THREE.ConeGeometry(0.65, 2.6, 12, 1, true);
  const pylonRedConeMat = new THREE.MeshBasicMaterial({
    color: 0xff3b4d, opacity: 0.24, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const pylonBlueConeMat = new THREE.MeshBasicMaterial({
    color: 0x3ea8ff, opacity: 0.24, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });

  // Crackling red/blue tether beam linking Kettle's shoulder strobe directly to the deployed EAS Security Pylon!
  const tetherGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 6);
  tetherGeo.rotateX(Math.PI / 2);
  const tetherMat = new THREE.MeshBasicMaterial({
    color: 0xff4d5a, opacity: 0.82, transparent: true, depthWrite: false, toneMapped: false,
  });
  const pylonTether = new THREE.Mesh(tetherGeo, tetherMat);
  pylonTether.name = 'guardPylonTether';
  pylonTether.visible = false;
  fxGroup.add(pylonTether);

  // Dynamic weakpoint hitboxes (added/removed on zombie.hitboxes so every gun/melee can hit them!)
  const capSize = interruptCfg?.hitboxSize ?? [0.34, 0.34, 0.44];
  const capLocalBox = new THREE.Box3(
    new THREE.Vector3(-capSize[0] * 0.5, -capSize[1] * 0.5, -capSize[2] * 0.5),
    new THREE.Vector3(capSize[0] * 0.5, capSize[1] * 0.5, capSize[2] * 0.5),
  );
  const capToWorld = new THREE.Matrix4();
  const capToLocal = new THREE.Matrix4();
  const capacitorHitbox: GuardHitbox = {
    part: 'weakpoint', kind: 'capacitor',
    box: new THREE.Box3(), localBox: capLocalBox, toLocal: capToLocal, toWorld: capToWorld,
  };

  const radSize = cfg.radioHitboxSize ?? [0.26, 0.34, 0.24];
  const radLocalBox = new THREE.Box3(
    new THREE.Vector3(-radSize[0] * 0.5, -radSize[1] * 0.5, -radSize[2] * 0.5),
    new THREE.Vector3(radSize[0] * 0.5, radSize[1] * 0.5, radSize[2] * 0.5),
  );
  const radToWorld = new THREE.Matrix4();
  const radToLocal = new THREE.Matrix4();
  const radioHitbox: GuardHitbox = {
    part: 'weakpoint', kind: 'radio',
    box: new THREE.Box3(), localBox: radLocalBox, toLocal: radToLocal, toWorld: radToWorld,
  };

  const pylonHitbox: GuardHitbox = { part: 'weakpoint', kind: 'pylon', box: new THREE.Box3() };

  // Encounter state
  let threshold = 0, phase: GuardPhase = 'chasing', left = 0, headshots = 0, totalHeadshots = 0, broken = false, backup = 0, slow = 0;
  let lockdownAnnounced = false, arenaLockdown = false;
  let taserIn = shot?.initialCooldownSeconds ?? Infinity;
  let taserWindup = 0;
  let capacitorHp = 0;
  let radioHp = Math.max(1, zombie.maxHealth * 0.03);
  let stunState: GuardStunState = null; // null | 'shortCircuit' | 'sabotageStun'
  let stunLeft = 0;
  let fxClock = 0;
  let activePylon: ActivePylon | null = null; // { group, ring, beacon, position, hp, maxHp }
  let flyingHat: FlyingHat | null = null; // { group, vx, vy, vz, age, maxAge, materials }
  const taserAim = new THREE.Vector3();
  let shutters: GuardBarrier[] = [];
  const closed = new Set<GuardBarrier>();

  function setExtraHitboxActive(hb: ZombieHitbox, active: boolean): void {
    const idx = zombie.hitboxes.indexOf(hb);
    if (active && idx < 0) zombie.hitboxes.push(hb);
    else if (!active && idx >= 0) zombie.hitboxes.splice(idx, 1);
  }

  function clearPylon(burst = false): void {
    pylonTether.visible = false;
    if (!activePylon) return;
    if (burst && effects) {
      effects.splat(activePylon.position.clone().setY(activePylon.position.y + 0.9), UP, [0xff4d5a, 0xffe14d, 0xffffff], 36);
    }
    activePylon.group.removeFromParent();
    activePylon = null;
    setExtraHitboxActive(pylonHitbox, false);
  }

  function spawnEasPylon(): void {
    clearPylon(false);
    // Pick a clean spot ~2.0 m beside Kettle (or at Kettle's feet if cramped).
    const angles = [Math.PI * 0.5, -Math.PI * 0.5, 0, Math.PI];
    let px = zombie.position.x;
    let py = zombie.position.y;
    let pz = zombie.position.z;
    for (const a of angles) {
      const tx = zombie.position.x + Math.cos(a) * 2.0;
      const tz = zombie.position.z + Math.sin(a) * 2.0;
      _vecA.set(tx, py, tz);
      if (!colliders || !overlapsSolid(_vecA, 0.35, pylonCfg.height, colliders, 0.2, 0.02)) {
        px = tx;
        pz = tz;
        break;
      }
    }
    const g = new THREE.Group();
    g.name = 'guardEasPylon';
    g.position.set(px, py, pz);
    g.rotation.y = Math.atan2(player.position.x - px, player.position.z - pz);

    const body = new THREE.Mesh(pylonBodyGeo, pylonMats);
    body.position.y = pylonCfg.height * 0.5;
    const beacon = new THREE.Mesh(pylonBeaconGeo, pylonBeaconMat);
    beacon.position.y = pylonCfg.height + 0.08;
    const rotor = new THREE.Group();
    rotor.position.y = pylonCfg.height + 0.12;
    const rCone = new THREE.Mesh(pylonConeGeo, pylonRedConeMat);
    rCone.rotation.z = Math.PI * 0.5;
    rCone.position.x = 1.3;
    const bCone = new THREE.Mesh(pylonConeGeo, pylonBlueConeMat);
    bCone.rotation.z = -Math.PI * 0.5;
    bCone.position.x = -1.3;
    rotor.add(rCone, bCone);
    const ring = new THREE.Mesh(pylonRingGeo, pylonRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    g.add(body, beacon, rotor, ring);
    fxGroup.add(g);

    const pos = new THREE.Vector3(px, py, pz);
    const maxHp = Math.max(1, zombie.maxHealth * (pylonCfg.healthFraction ?? 0.05));
    activePylon = { group: g, ring, beacon, rotor, position: pos, hp: maxHp, maxHp };
    const hw = Math.max(0.32, pylonCfg.width * 0.72);
    pylonHitbox.box.min.set(px - hw, py, pz - hw);
    pylonHitbox.box.max.set(px + hw, py + pylonCfg.height + 0.2, pz + hw);
    setExtraHitboxActive(pylonHitbox, true);
  }

  function release(announce = false): void {
    const wasAnnounced = lockdownAnnounced;
    for (const barrier of closed) barrier.open();
    closed.clear(); shutters = []; backup = 0; phase = 'chasing'; lockdownAnnounced = false;
    clearPylon(false);
    if (arenaLockdown) {
      arenaLockdown = false;
      if (state) state.machineLockdown = false;
    }
    if (announce && wasAnnounced) onPhase('released');
  }

  function occupied(box: THREE.Box3): boolean {
    const bodies: GuardOccupant[] = [player, ...zombies.zombies.filter(z => z.isAlive)];
    return bodies.some(body => {
      const r = body.type?.radius ?? feel.player.radius;
      const h = body.type?.height ?? body.height ?? 0;
      const p = body.position;
      return p.x + r > box.min.x && p.x - r < box.max.x && p.z + r > box.min.z && p.z - r < box.max.z
        && p.y < box.max.y && p.y + h > box.min.y;
    });
  }

  function syncExtraHitboxes(baseY = zombie.position.y): void {
    if (disposed || !zombie.isAlive) {
      setExtraHitboxActive(capacitorHitbox, false);
      setExtraHitboxActive(radioHitbox, false);
      setExtraHitboxActive(pylonHitbox, false);
      return;
    }
    const capActive = Boolean(interruptCfg && taserWindup > 0 && !stunState);
    if (capActive) {
      guardModel.computeGuardUpperPartMatrix(zombie, baseY, interruptCfg.hitboxOffset, capToWorld);
      capToLocal.copy(capToWorld).invert();
      capacitorHitbox.box.copy(capLocalBox).applyMatrix4(capToWorld);
    }
    setExtraHitboxActive(capacitorHitbox, capActive);

    const radActive = !broken && (phase === 'alarm' || phase === 'lockdown');
    if (radActive) {
      guardModel.computeGuardUpperPartMatrix(zombie, baseY, cfg.radioHitboxOffset ?? [0.20, 0.42, -0.18], radToWorld);
      radToLocal.copy(radToWorld).invert();
      radioHitbox.box.copy(radLocalBox).applyMatrix4(radToWorld);
    }
    setExtraHitboxActive(radioHitbox, radActive);

    setExtraHitboxActive(pylonHitbox, Boolean(activePylon));
  }

  function syncVisualState(): void {
    let poseState: string | null = zombie.state;
    if (stunState) poseState = stunState;
    else if (taserWindup > 0) poseState = 'taserWindup';
    else if (phase === 'alarm') poseState = 'lockdownCall';

    zombie.guardPoseState = poseState;
    zombie.guardLockdownActive = phase === 'alarm' || phase === 'lockdown';
    zombie.guardRadioBroken = broken;
    zombie.guardExposed = Boolean(stunState || zombie.state === 'crashed');
    zombie.guardTaserProgress = (shot && taserWindup > 0) ? Math.max(0, Math.min(1, 1 - taserWindup / Math.max(0.05, shot.windupSeconds))) : 0;
    zombie.controlled = Boolean(stunState || taserWindup > 0);
    zombie.bossFlinchScale = (stunState || taserWindup > 0 || zombie.state === 'chargeTelegraph' || zombie.state === 'charging') ? 0.14 : 0.55;

    // Boss bar tone only (zero instructional text above Kettle's health bar).
    const tone: 'guard' | 'warn' | 'exposed' = zombie.guardExposed
      ? 'exposed'
      : (taserWindup > 0 || zombie.state === 'chargeTelegraph' || zombie.state === 'charging' || zombie.guardLockdownActive)
        ? 'warn'
        : 'guard';
    zombie.bossBarState = { notice: '', tone };
  }

  function triggerShortCircuit(triggerSource: string | null | undefined, triggerWeaponId: string | null | undefined): void {
    if (disposed || !zombie.isAlive || !interruptCfg) return;
    taserWindup = 0;
    taserIn = shot.cooldownSeconds;
    laserBeam.visible = false;
    coord?.releaseCritical(zombie);
    playCue('guardShortCircuit');
    if (effects) {
      _vecA.setFromMatrixPosition(capToWorld);
      effects.splat(_vecA, UP, interruptCfg.burstColors ?? [0x8ef7ff, 0xffe14d, 0xffffff], 42);
    }
    stunState = 'shortCircuit';
    stunLeft = interruptCfg.stunSeconds;
    zombie.controlled = true;
    zombie.velocity.x = zombie.velocity.z = 0;

    const chunk = zombie.maxHealth * interruptCfg.chunkFraction;
    if (chunk > 0) {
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

  function sabotageLockdown(triggerSource: string | null | undefined, triggerWeaponId: string | null | undefined, { dealChunk = true }: { dealChunk?: boolean } = {}): void {
    if (broken || disposed) return;
    broken = true;
    clearPylon(true);
    release(false);
    playCue('guardShortCircuit');
    if (effects) {
      _vecA.copy(zombie.position).setY(zombie.position.y + 1.45);
      effects.splat(_vecA, UP, [0xff5d6c, 0xffe14d, 0x8ef7ff], 38);
    }
    onPhase('radioBroken');
    if (zombie.isAlive) {
      taserWindup = 0;
      laserBeam.visible = false;
      stunState = 'sabotageStun';
      stunLeft = cfg.sabotageStunSeconds ?? 2.2;
      zombie.controlled = true;
      zombie.velocity.x = zombie.velocity.z = 0;
      const chunk = dealChunk ? zombie.maxHealth * (cfg.sabotageChunkFraction ?? 0.12) : 0;
      if (chunk > 0) {
        zombie.takeHit({
          damage: chunk,
          part: 'body',
          source: triggerSource ?? 'gun',
          weaponId: triggerWeaponId ?? null,
          mechanic: true,
        });
      }
    }
    syncExtraHitboxes();
    syncVisualState();
  }

  function popHeadgear(): void {
    if (zombie.guardHatPopped) return;
    zombie.guardHatPopped = true;
    const hatMaterials: THREE.Material[] = [];
    const hat: THREE.Group = guardModel.buildGuardHeadgear({ materials: hatMaterials });
    hat.position.set(zombie.position.x, zombie.position.y + 1.68, zombie.position.z);
    hat.rotation.y = zombie.yaw;
    fxGroup.add(hat);
    const backX = Math.sin(zombie.yaw);
    const backZ = Math.cos(zombie.yaw);
    flyingHat = {
      group: hat,
      vx: backX * 2.4 + (Math.random() - 0.5) * 1.4,
      vy: 4.4,
      vz: backZ * 2.4 + (Math.random() - 0.5) * 1.4,
      age: 0,
      maxAge: 0.95,
      materials: hatMaterials,
    };
  }

  function clearFlyingHat(): void {
    if (!flyingHat) return;
    flyingHat.group.removeFromParent();
    for (const m of flyingHat.materials) m.dispose();
    flyingHat = null;
  }

  // Classify which active weakpoint hitbox a world-space hit point belongs to.
  function classifyWeakpoint(point: THREE.Vector3 | null): GuardHitbox['kind'] | null {
    if (!point) return taserWindup > 0 ? 'capacitor' : (activePylon ? 'pylon' : 'radio');
    let bestKind: GuardHitbox['kind'] | null = null;
    let bestDist = Infinity;
    const candidates: (GuardHitbox | null)[] = [
      taserWindup > 0 && !stunState ? capacitorHitbox : null,
      !broken && (phase === 'alarm' || phase === 'lockdown') ? radioHitbox : null,
      activePylon ? pylonHitbox : null,
    ];
    for (const hb of candidates) {
      if (!hb) continue;
      hb.box.clampPoint(point, _vecB);
      const d = _vecB.distanceToSquared(point);
      if (d < bestDist) {
        bestDist = d;
        bestKind = hb.kind;
      }
    }
    return bestKind;
  }

  zombie.updateExtraHitboxes = syncExtraHitboxes;
  zombie.onBeforeHit = ({ damage, part, source, weaponId, point, mechanic }) => {
    if (disposed || !zombie.isAlive) return null;
    if (mechanic) return { damageMultiplier: 1, feedback: 'weakpoint' };

    const isPrecision = source === 'gun' || source === 'melee';
    if (part === 'weakpoint' && isPrecision) {
      const kind = classifyWeakpoint(point);
      if (kind === 'capacitor' && taserWindup > 0 && !stunState) {
        if (effects && point) effects.splat(point, UP, [0x8ef7ff, 0xffffff], 12);
        return {
          damageMultiplier: 1.35,
          feedback: 'weakpoint',
          onApplied: () => {
            if (disposed || !zombie.isAlive || taserWindup <= 0) return;
            capacitorHp -= damage;
            if (capacitorHp <= 0) triggerShortCircuit(source, weaponId);
          },
        };
      }
      if (kind === 'pylon' && activePylon) {
        if (effects && point) effects.splat(point, UP, [0xff5d6c, 0xffe14d], 14);
        return {
          damageMultiplier: 0.4, // pylon takes the brunt, then sabotage chunk hits Kettle on break
          feedback: 'weakpoint',
          onApplied: () => {
            if (disposed || !activePylon) return;
            activePylon.hp -= damage;
            if (activePylon.hp <= 0) sabotageLockdown(source, weaponId);
          },
        };
      }
      if (kind === 'radio' && !broken && (phase === 'alarm' || phase === 'lockdown')) {
        if (effects && point) effects.splat(point, UP, [0xff5d6c, 0x8ef7ff], 12);
        return {
          damageMultiplier: 1.25,
          feedback: 'weakpoint',
          onApplied: () => {
            if (disposed || broken) return;
            radioHp -= damage;
            if (radioHp <= 0) sabotageLockdown(source, weaponId);
          },
        };
      }
    }

    if (stunState === 'shortCircuit' && interruptCfg) {
      return { damageMultiplier: interruptCfg.damageMultiplier, feedback: 'exposed' };
    }
    if (stunState === 'sabotageStun') {
      return { damageMultiplier: 1.4, feedback: 'exposed' };
    }
    // During active Lockdown (outside Phase 2 shift armor), Code Red overdrive softens lazy body spray
    // (0.65x + guarded sparks) so the crosshair cues the player to shoot his flashing radio, pylon, or head!
    if (!broken && (phase === 'alarm' || phase === 'lockdown') && part === 'body' && isPrecision && cfg.bodyDamageMultiplier && !(zombie.phaseShiftTimer > 0)) {
      if (effects && point) effects.splat(point, UP, [0xff4d5a, 0x3ea8ff, 0xffffff], 6);
      return { damageMultiplier: cfg.bodyDamageMultiplier, feedback: 'guarded' };
    }
    return null;
  };

  // Authoritative fixed-tick control while stunned OR planted in overcharged taserWindup;
  // returns false otherwise so Kettle's standard chase & charge state machine runs cleanly.
  zombie.control = (dt, ctx) => {
    if (disposed || !zombie.isAlive) return false;
    if (stunState) {
      zombie.standStill(dt, ctx);
      stunLeft -= dt;
      if (stunLeft <= 1e-9) {
        stunState = null;
        stunLeft = 0;
        zombie.controlled = false;
        syncVisualState();
        return false;
      }
      return true;
    }
    if (taserWindup > 0) {
      zombie.standStill(dt, ctx);
      zombie.faceToward(taserAim, dt * 4);
      return true;
    }
    zombie.controlled = false;
    return false;
  };

  function fireTaserBolt(): void {
    if (!shot) return;
    const origin = zombie.position.clone();
    origin.y += 1.35;
    const dir = taserAim.clone().sub(origin);
    const len = dir.length();
    if (len < 0.01) return;
    dir.divideScalar(len);
    const boltGroupItem = new THREE.Group();
    boltGroupItem.add(new THREE.Mesh(boltGeo, boltMat), new THREE.Mesh(boltCoreGeo, boltCoreMat));
    boltGroupItem.position.copy(origin);
    boltGroupItem.lookAt(taserAim);
    boltGroup.add(boltGroupItem);
    bolts.push({ position: origin, velocity: dir.multiplyScalar(shot.speed), remaining: shot.maxSeconds, mesh: boltGroupItem });
    playCue('guardTaserFire', origin);
    effects?.splat(origin, UP, [shot.color, shot.coreColor], 12);
  }

  function updateBolts(dt: number): void {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const bolt = bolts[i];
      bolt.remaining -= dt;
      bolt.position.addScaledVector(bolt.velocity, dt);
      bolt.mesh.position.copy(bolt.position);
      const hitWall = colliders && overlapsSolid(bolt.position, 0.12, 0.2, colliders, 0);
      const playerMidY = player.position.y + (player.height ?? 1.7) * 0.55;
      const hitPlayer = !state?.over
        && Math.hypot(bolt.position.x - player.position.x, bolt.position.z - player.position.z) <= shot.hitRadius
        && Math.abs(bolt.position.y - playerMidY) <= 0.95;
      if (hitPlayer) {
        slow = Math.max(slow, zombie.type.taserSlow.seconds);
        const dx = zombie.position.x - player.position.x;
        const dz = zombie.position.z - player.position.z;
        const len = Math.hypot(dx, dz) || 1;
        events?.emit?.('playerHit', {
          zombie,
          damage: shot.damage,
          source: 'taserShot',
          attackerPosition: zombie.position.clone(),
          hitDirection: { x: dx / len, z: dz / len },
        });
        effects?.splat(bolt.position, UP, [shot.color, shot.coreColor], 16);
      }
      if (hitPlayer || hitWall || bolt.remaining <= 0) {
        bolt.mesh.removeFromParent();
        bolts.splice(i, 1);
      }
    }
  }

  function updateTaserShot(dt: number): void {
    if (!shot || zombie.speed <= 0 || stunState) {
      laserBeam.visible = false;
      return;
    }
    if (taserWindup > 0) {
      if (zombie.state !== 'chasing') {
        taserWindup = 0;
        laserBeam.visible = false;
        return;
      }
      taserWindup -= dt;
      zombie.faceToward(taserAim, dt * 3);
      // Draw 3D cyan laser sightline from Kettle's raised baton capacitor to locked target
      guardModel.computeGuardUpperPartMatrix(zombie, zombie.position.y, interruptCfg?.hitboxOffset ?? [0.28, 0.42, -0.58], capToWorld);
      _vecA.setFromMatrixPosition(capToWorld);
      const dist = _vecA.distanceTo(taserAim);
      if (dist > 0.1) {
        const prog = Math.max(0, Math.min(1, 1 - taserWindup / Math.max(0.05, shot.windupSeconds)));
        const peaking = prog > 0.72;
        const pulse = (0.85 + 0.65 * prog) * (0.85 + 0.35 * Math.sin(fxClock * 42));
        laserBeam.visible = true;
        laserBeam.position.lerpVectors(_vecA, taserAim, 0.5);
        laserBeam.lookAt(taserAim);
        laserBeam.scale.set(pulse, pulse, dist);
        laserMat.color.setHex(peaking ? 0xfff2a8 : 0x8ef7ff);
        laserMat.opacity = 0.55 + 0.40 * prog;
      }
      if (taserWindup <= 1e-9) {
        taserWindup = 0;
        laserBeam.visible = false;
        taserIn = shot.cooldownSeconds;
        coord?.releaseCritical(zombie);
        fireTaserBolt();
      }
      return;
    }
    laserBeam.visible = false;
    if (zombie.state !== 'chasing') return;
    taserIn -= dt * enrage.cooldownRate();
    if (taserIn > 0) return;
    const dist = zombie.position.distanceTo(player.position);
    if (dist < shot.minRange || dist > shot.maxRange || zombie.wallBetween(player, colliders)) {
      taserIn = 0.5;
      return;
    }
    if (coord && !coord.requestCritical(zombie, { kind: 'taser', duration: shot.windupSeconds + 0.4 })) {
      taserIn = 0.25;
      return;
    }
    taserWindup = shot.windupSeconds;
    capacitorHp = Math.max(1, zombie.maxHealth * (interruptCfg?.healthFraction ?? 0.035));
    taserAim.copy(player.position);
    taserAim.y += (player.height ?? 1.7) * 0.55;
    playCue('guardTaserCharge');
  }

  function updateLungeLane(dt: number): void {
    const showLane = !stunState && (zombie.state === 'chargeTelegraph' || zombie.state === 'charging');
    laneMesh.visible = showLane;
    if (!showLane) return;
    const dx = zombie.chargeDir ? zombie.chargeDir.x : -Math.sin(zombie.yaw);
    const dz = zombie.chargeDir ? zombie.chargeDir.z : -Math.cos(zombie.yaw);
    const len = zombie.state === 'charging'
      ? Math.max(1.5, zombie.chargeLeft ?? zombie.type.charge.maxMeters)
      : Math.min(zombie.type.charge.maxMeters, zombie.position.distanceTo(player.position) + zombie.type.charge.overshootMeters);
    const width = (zombie.type.charge.laneHalfWidth ?? 0.45) * 2.2;
    laneMesh.position.set(
      zombie.position.x + dx * (len * 0.5),
      zombie.position.y + 0.032,
      zombie.position.z + dz * (len * 0.5),
    );
    laneMesh.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx, -dz));
    laneMesh.scale.set(width, Math.max(1, len), 1);
    if (lungeLaneTex) {
      lungeLaneTex.repeat.set(1, Math.max(1, len / 2.2));
      lungeLaneTex.offset.y = (lungeLaneTex.offset.y - dt * (zombie.state === 'charging' ? 3.2 : 1.6)) % 1;
    }
  }

  function updateWorldFx(dt: number): void {
    fxClock += dt;
    if (activePylon) {
      const pulse = (fxClock * 1.1) % 1;
      const r = 0.5 + pulse * (pylonCfg.pulseRadius ?? 4.5);
      activePylon.ring.scale.set(r, r, 1);
      pylonRingMat.opacity = (1 - pulse) * 0.52;
      pylonBeaconMat.emissiveIntensity = 0.8 + 1.4 * Math.abs(Math.sin(fxClock * 10));
      if (activePylon.rotor) activePylon.rotor.rotation.y = fxClock * 11;
      // Draw crackling red/blue tether beam linking Kettle's shoulder strobe to the EAS Pylon top beacon
      guardModel.computeGuardUpperPartMatrix(zombie, zombie.position.y, cfg.radioHitboxOffset ?? [0.20, 0.42, -0.18], radToWorld);
      _vecA.setFromMatrixPosition(radToWorld);
      _vecB.copy(activePylon.position).setY(activePylon.position.y + pylonCfg.height + 0.10);
      const tDist = _vecA.distanceTo(_vecB);
      if (tDist > 0.15) {
        pylonTether.visible = true;
        pylonTether.position.lerpVectors(_vecA, _vecB, 0.5);
        pylonTether.lookAt(_vecB);
        const w = 0.8 + 0.45 * Math.sin(fxClock * 28);
        pylonTether.scale.set(w, w, tDist);
        tetherMat.color.setHex(Math.sin(fxClock * 18) > 0 ? 0xff4d5a : 0x3ea8ff);
      } else {
        pylonTether.visible = false;
      }
    } else {
      pylonTether.visible = false;
    }
    if (flyingHat) {
      flyingHat.age += dt;
      flyingHat.vy -= feel.movement.gravity * dt;
      flyingHat.group.position.x += flyingHat.vx * dt;
      flyingHat.group.position.y += flyingHat.vy * dt;
      flyingHat.group.position.z += flyingHat.vz * dt;
      flyingHat.group.rotation.x += dt * 9.5;
      flyingHat.group.rotation.z += dt * 6.5;
      if (flyingHat.age >= flyingHat.maxAge) clearFlyingHat();
    }
  }

  syncVisualState();
  syncExtraHitboxes();

  const behavior: GuardBehavior = {
    get surfaceSpeed() { return slow > 0 ? zombie.type.taserSlow.speed : 1; },
    get bolts() { return bolts; },
    get pylon() { return activePylon; },
    get stunState() { return stunState; },
    get taserWindup() { return taserWindup; },
    get capacitorHitbox() { return capacitorHitbox; },
    get radioHitbox() { return radioHitbox; },
    get pylonHitbox() { return pylonHitbox; },
    onPlayerHit({ source }: { source?: string } = {}) {
      if (zombie.state === 'charging' || source === 'taserShot') slow = zombie.type.taserSlow.seconds;
    },
    onHit({ headshot, melee }) {
      if (headshot) {
        totalHeadshots += 1;
        if (totalHeadshots >= (hatPopCfg?.headshots ?? 2)) popHeadgear();
      }
      if (!headshot || melee || broken || !['alarm', 'lockdown'].includes(phase)) return;
      if (++headshots < cfg.headshots) return;
      sabotageLockdown('gun', null, { dealChunk: true });
    },
    update(dt) {
      if (disposed) return 1;
      slow = Math.max(0, slow - dt);
      updateBolts(dt);
      updateWorldFx(dt);
      if (zombie.state === 'spawning') {
        syncVisualState();
        return this.surfaceSpeed;
      }
      enrage.update();
      if (coord) {
        if (zombie.state === 'chargeTelegraph' || zombie.state === 'charging') {
          coord.requestCritical(zombie, { kind: 'charge', duration: 1.5 });
        } else if (taserWindup <= 0) {
          coord.releaseCritical(zombie);
          if (zombie.state === 'chasing' && coord.hasOtherCritical(zombie)) {
            zombie.chargeCooldown = Math.max(zombie.chargeCooldown, 0.25);
          }
        }
      }
      updateTaserShot(dt);
      updateLungeLane(dt);
      if (arenaLockdown && zombie.chargeCooldown > 0 && cfg.chargeCooldownScale > 0) {
        zombie.chargeCooldown = Math.max(0, zombie.chargeCooldown - dt * (1 / cfg.chargeCooldownScale - 1));
      }
      if (phase === 'chasing') {
        if (!broken && threshold < cfg.thresholds.length && zombie.health <= zombie.maxHealth * cfg.thresholds[threshold]) {
          threshold += 1; phase = 'alarm'; left = cfg.alarmSeconds;
          radioHp = Math.max(1, zombie.maxHealth * 0.03);
          playCue('guardRadioSquelch');
          if (map.barriersAround(player.position).some(d => d.isOpen)) onPhase('alarm');
        }
        syncExtraHitboxes();
        syncVisualState();
        return this.surfaceSpeed;
      }
      left -= dt;
      if (phase === 'alarm') {
        if (left > 1e-9) {
          syncExtraHitboxes();
          syncVisualState();
          return this.surfaceSpeed;
        }
        // Resolve the player's CURRENT area after the warning, so crossing the
        // boundary during the alarm cannot close a different room around them.
        shutters = map.barriersAround(player.position).filter(d => d.isOpen).map(d => d.barrier);
        phase = 'lockdown';
        const arenaTwist = shutters.length === 0 && getRules?.().bossArenaTwists === true;
        if (arenaTwist) {
          left = cfg.arenaSeconds ?? cfg.seconds;
          backup = cfg.arenaBackup ?? cfg.backup;
          arenaLockdown = true;
          lockdownAnnounced = true;
          if (state) state.machineLockdown = true;
          spawnEasPylon();
          onPhase('emergencyLockdown');
        } else {
          left = cfg.seconds;
          backup = cfg.backup;
          lockdownAnnounced = shutters.length > 0;
          if (lockdownAnnounced) onPhase('lockdown');
        }
      }
      if (left <= 1e-9) {
        release(true);
        syncExtraHitboxes();
        syncVisualState();
        return this.surfaceSpeed;
      }
      for (const barrier of shutters) {
        if (closed.has(barrier) || occupied(barrier.collider)) continue;
        barrier.close(); closed.add(barrier);
      }
      const overflow = getRules?.().allowBackupOverflow === true;
      while (backup > 0 && (overflow || rounds.remainingToSpawn > 0)) {
        const isOverflow = rounds.remainingToSpawn <= 0;
        if (!rounds.spawnBackup(cfg.backupType, isOverflow ? { ignoreQuota: true, noRewards: true } : {})) break;
        backup -= 1;
      }
      syncExtraHitboxes();
      syncVisualState();
      return this.surfaceSpeed;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      enrage.dispose();
      coord?.releaseOwner(zombie);
      release();
      clearFlyingHat();
      setExtraHitboxActive(capacitorHitbox, false);
      setExtraHitboxActive(radioHitbox, false);
      setExtraHitboxActive(pylonHitbox, false);
      zombie.control = null;
      zombie.controlled = false;
      zombie.onBeforeHit = null;
      zombie.updateExtraHitboxes = null;
      zombie.bossBarState = null;
      zombie.guardPoseState = null;
      zombie.guardLockdownActive = false;
      zombie.guardRadioBroken = false;
      zombie.guardExposed = false;
      zombie.guardHatPopped = false;
      zombie.guardTaserProgress = 0;
      zombie.bossFlinchScale = null;
      slow = 0;
      taserWindup = 0;
      stunState = null;
      fxGroup.removeFromParent();
      boltGroup.removeFromParent();
      boltGroup.clear();
      bolts.length = 0;
      boltGeo.dispose();
      boltMat.dispose();
      boltCoreGeo.dispose();
      boltCoreMat.dispose();
      laserGeo.dispose();
      laserMat.dispose();
      laneGeo.dispose();
      laneMat.dispose();
      pylonBodyGeo.dispose();
      pylonSideMat.dispose();
      pylonFaceMat.dispose();
      pylonBeaconGeo.dispose();
      pylonBeaconMat.dispose();
      pylonRingGeo.dispose();
      pylonRingMat.dispose();
      pylonConeGeo.dispose();
      pylonRedConeMat.dispose();
      pylonBlueConeMat.dispose();
      tetherGeo.dispose();
      tetherMat.dispose();
      lungeLaneTex?.dispose();
      pylonTex?.dispose();
    },
  };
  return behavior;
}
