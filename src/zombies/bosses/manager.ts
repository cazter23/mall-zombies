// =============================================================================
// DENNIS FAIRWEATHER (General Manager)
// Crowd-control disruption & priority target-picking boss ("Cancel the Meeting"):
//  - Mandatory Meeting + Breakable Whiteboard Cover: wheels a sculpted rolling
//    Dry-Erase Easel Whiteboard in front of his torso, softening frontal body
//    shots (0.45x + 'guarded'). Destroy the 3 red KPI magnet / easel-hinge
//    weakpoints (or flank behind the board) to shatter the whiteboard, cancel
//    the meeting immediately, deal a clean HP burst, stagger Dennis (1.45x
//    exposed), and demoralize nearby attendees.
//  - "Employee of the Quarter" Tethered Interns: Direct Reports mark up to 3
//    nearby zombies with glowing green overhead badges and visible green tether
//    lines from Dennis's clipboard. While any marked employee lives, Dennis
//    gains delegated-liability body armor (0.60x body damage); killing a marked
//    employee shocks Dennis's morale (instant HP chunk + strips armor).
//  - Spinning Memo Volley: telegraphed horizontal fan of spinning red "FINAL
//    WARNING" paper memos forcing lateral strafing.
// =============================================================================

import * as THREE from 'three';
import { overlapsSolid } from '../../world/collision.ts';
import type { ManagerBossConfig } from '../../config/bosses.ts';
import type { BossBehavior, BossBehaviorOptions } from '../../game/bossDirector.ts';
import { createBossEnrage } from './enrage.ts';
import { createMemoTexture, createEmployeeBadgeTexture } from './managerArt.js';
import {
  createRollingWhiteboard,
  computeManagerUpperPartMatrix,
  WHITEBOARD_HINGE_OFFSETS,
} from './managerModel.js';
import type { Zombie, ZombieHitbox } from '../zombie.ts';

interface ManagerZombie extends Zombie {
  type: ManagerBossConfig;
  enraged: boolean;
  bossFlinchScale: number | null;
  managerPoseState: string | null;
  managerTetherCount: number;
  managerExposed: boolean;
}

interface KpiHingeHitbox extends ZombieHitbox {
  kind: 'kpiHinge';
  index: number;
  box: THREE.Box3;
  localBox: THREE.Box3;
  toLocal: THREE.Matrix4;
  toWorld: THREE.Matrix4;
}

interface RollingWhiteboard {
  readonly root: THREE.Group;
  readonly visible: boolean;
  show(position: THREE.Vector3, yaw: number, activeMask?: boolean[]): void;
  sync(position: THREE.Vector3, yaw: number, dt: number, clock?: number, activeMask?: boolean[] | null): void;
  setHingeAlive(index: number, alive: boolean): void;
  getHingeWorldMatrix(index: number, outMat: THREE.Matrix4): THREE.Matrix4;
  shatter(): void;
  hide(): void;
  dispose(): void;
}

interface ManagerModelApi {
  createRollingWhiteboard(scene: THREE.Scene, cfg?: { frontDistance?: number }): RollingWhiteboard;
  computeManagerUpperPartMatrix(zombie: ManagerZombie, baseY: number, offset: readonly number[], outWorld: THREE.Matrix4): THREE.Matrix4;
}

const managerModel: ManagerModelApi = {
  createRollingWhiteboard,
  computeManagerUpperPartMatrix,
};

interface TetherEntry {
  remaining: number;
  badgeGroup: THREE.Group;
  beamMesh: THREE.Mesh;
}

interface MemoProjectile {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  remaining: number;
  spin: number;
  mesh: THREE.Mesh;
}

type ManagerPhase = 'chasing' | 'meeting' | 'stunned';

/** The behaviour handle returned by createManagerBehavior. */
export interface ManagerBehavior extends BossBehavior {
  readonly phase: ManagerPhase;
  readonly hingeHitboxes: KpiHingeHitbox[];
  readonly hingesRemaining: number;
  readonly tetheredEmployees: Zombie[];
  readonly memos: MemoProjectile[];
  readonly memoWindup: number;
  readonly whiteboard: RollingWhiteboard;
}

const UP = new THREE.Vector3(0, 1, 0);
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _clipMat = new THREE.Matrix4();

export function createManagerBehavior(options: BossBehaviorOptions): ManagerBehavior {
  const { scene, zombies, rounds, colliders, player, events, effects, sound, soundStage = null, state, onPhase, getRules = null, coord } = options;
  const zombie = options.zombie as ManagerZombie;
  const cfg = zombie.type.meeting;
  const report = zombie.type.report;
  const coverRaw = cfg.whiteboardCover ?? {};
  const coverCfg = {
    frontDistance: coverRaw.frontDistance ?? 1.08,
    frontalCos: coverRaw.frontalCos ?? 0.30,
    frontalBodyMultiplier: coverRaw.frontalBodyMultiplier ?? 0.45,
    hingeHealthFraction: coverRaw.hingeHealthFraction ?? 0.025,
    hingeHitboxSize: coverRaw.hingeHitboxSize ?? [0.34, 0.34, 0.28],
    shatterChunkFraction: coverRaw.shatterChunkFraction ?? 0.12,
    stunDamageMultiplier: coverRaw.stunDamageMultiplier ?? 1.45,
    demoralizeSeconds: coverRaw.demoralizeSeconds ?? 4.0,
    demoralizeSlowFraction: coverRaw.demoralizeSlowFraction ?? 0.55,
    demoralizeStunSeconds: coverRaw.demoralizeStunSeconds ?? 1.2,
  };
  const tetherRaw = zombie.type.tether ?? {};
  const tetherCfg = {
    maxMarked: tetherRaw.maxMarked ?? 3,
    seconds: tetherRaw.seconds ?? 12.0,
    armorBodyMultiplier: tetherRaw.armorBodyMultiplier ?? 0.60,
    killChunkFraction: tetherRaw.killChunkFraction ?? 0.06,
    shockSeconds: tetherRaw.shockSeconds ?? 0.75,
    clipboardOffset: tetherRaw.clipboardOffset ?? [0.30, 0.44, -0.52],
  };
  const memoRaw = zombie.type.memoVolley ?? {};
  const memoCfg = {
    cooldownSeconds: memoRaw.cooldownSeconds ?? 6.5,
    initialCooldownSeconds: memoRaw.initialCooldownSeconds ?? 3.5,
    windupSeconds: memoRaw.windupSeconds ?? 0.85,
    count: memoRaw.count ?? 5,
    enragedCount: memoRaw.enragedCount ?? 7,
    spreadRadians: memoRaw.spreadRadians ?? 0.68,
    speed: memoRaw.speed ?? 15.5,
    hitRadius: memoRaw.hitRadius ?? 0.55,
    maxSeconds: memoRaw.maxSeconds ?? 1.5,
    damage: memoRaw.damage ?? 18,
    minRange: memoRaw.minRange ?? 3.5,
    maxRange: memoRaw.maxRange ?? 18.0,
  };

  const board: RollingWhiteboard = managerModel.createRollingWhiteboard(scene, { frontDistance: coverCfg.frontDistance });
  const enrage = createBossEnrage({ zombie, effects, sound, onPhase, getRules });
  const reportSource = {}, meetingSource = {}, internSource = {}; // reports must not shorten a meeting's longer damage buff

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

  // Dynamic FX groups (marked dynamic for static batching safety)
  const fxGroup = new THREE.Group();
  fxGroup.name = 'managerFx';
  fxGroup.userData.dynamic = true;
  scene?.add(fxGroup);

  const memoGroup = new THREE.Group();
  memoGroup.name = 'managerMemos';
  memoGroup.userData.dynamic = true;
  scene?.add(memoGroup);

  // Employee of the Quarter overhead badge & green tether beam shared assets
  const badgeTex: THREE.Texture | null = createEmployeeBadgeTexture();
  const badgeGeo = new THREE.PlaneGeometry(0.46, 0.46);
  const badgeMat = new THREE.MeshBasicMaterial({
    color: badgeTex ? 0xffffff : 0x52ff9a,
    map: badgeTex ?? null,
    transparent: true,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const badgeRingGeo = new THREE.RingGeometry(0.24, 0.30, 18);
  const badgeRingMat = new THREE.MeshBasicMaterial({
    color: 0x4ef28a,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const beamGeo = new THREE.CylinderGeometry(0.028, 0.028, 1, 6);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x4ef28a,
    opacity: 0.78,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });

  // Spinning Memo Volley projectile & floor fan telegraph shared assets
  const memoTex: THREE.Texture | null = createMemoTexture();
  const memoGeo = new THREE.PlaneGeometry(0.38, 0.46);
  const memoMat = new THREE.MeshBasicMaterial({
    color: memoTex ? 0xffffff : 0xff4d5a,
    map: memoTex ?? null,
    side: THREE.DoubleSide,
  });
  const fanGeo = new THREE.RingGeometry(
    0.75,
    5.4,
    18,
    1,
    Math.PI * 0.5 - memoCfg.spreadRadians * 0.5,
    memoCfg.spreadRadians,
  );
  const fanMat = new THREE.MeshBasicMaterial({
    color: 0xff4d5a,
    opacity: 0.34,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const fanTelegraph = new THREE.Mesh(fanGeo, fanMat);
  fanTelegraph.name = 'managerMemoFanTelegraph';
  fanTelegraph.rotation.x = -Math.PI / 2;
  fanTelegraph.visible = false;
  fxGroup.add(fanTelegraph);

  // 3 oriented KPI magnet / easel-hinge weakpoint hitboxes registered on zombie.hitboxes during meeting
  const [hx, hy, hz] = coverCfg.hingeHitboxSize;
  const hingeLocalBox = new THREE.Box3(
    new THREE.Vector3(-hx * 0.5, -hy * 0.5, -hz * 0.5),
    new THREE.Vector3(hx * 0.5, hy * 0.5, hz * 0.5),
  );
  const hingeHitboxes: KpiHingeHitbox[] = WHITEBOARD_HINGE_OFFSETS.map((_, idx): KpiHingeHitbox => ({
    part: 'weakpoint',
    kind: 'kpiHinge',
    index: idx,
    box: new THREE.Box3(),
    localBox: hingeLocalBox,
    toLocal: new THREE.Matrix4(),
    toWorld: new THREE.Matrix4(),
  }));

  // Encounter state
  let threshold = 0;
  let phase: ManagerPhase = 'chasing'; // 'chasing' | 'meeting' | 'stunned'
  let left = 0;
  let healthAtStart = 0;
  let reportIn = report.interval;
  let boardShattered = false;
  const hinges = WHITEBOARD_HINGE_OFFSETS.map(() => 0);

  let memoIn = memoCfg.initialCooldownSeconds;
  let memoWindup = 0;
  const memoAim = new THREE.Vector3();
  const memos: MemoProjectile[] = [];

  let moraleShockTimer = 0;
  let fxClock = 0;
  const tethered = new Map<Zombie, TetherEntry>(); // empZombie -> { remaining, badgeGroup, beamMesh }

  function setExtraHitboxActive(hb: ZombieHitbox, active: boolean): void {
    const idx = zombie.hitboxes.indexOf(hb);
    if (active && idx < 0) zombie.hitboxes.push(hb);
    else if (!active && idx >= 0) zombie.hitboxes.splice(idx, 1);
  }

  function syncExtraHitboxes(): void {
    if (disposed || !zombie.isAlive || phase !== 'meeting' || boardShattered) {
      for (const hb of hingeHitboxes) setExtraHitboxActive(hb, false);
      return;
    }
    for (let i = 0; i < hingeHitboxes.length; i++) {
      const hb = hingeHitboxes[i];
      const active = hinges[i] > 0;
      if (active) {
        board.getHingeWorldMatrix(i, hb.toWorld);
        hb.toLocal.copy(hb.toWorld).invert();
        hb.box.copy(hb.localBox).applyMatrix4(hb.toWorld);
      }
      setExtraHitboxActive(hb, active);
    }
  }

  function syncVisualState(): void {
    let poseState: string | null = zombie.state;
    if (phase === 'stunned') poseState = 'stunned';
    else if (phase === 'meeting') poseState = 'meeting';
    else if (memoWindup > 0) poseState = 'memoWindup';
    else if (moraleShockTimer > 0) poseState = 'moraleShock';

    zombie.managerPoseState = poseState;
    zombie.managerTetherCount = tethered.size;
    zombie.managerExposed = phase === 'stunned';
    zombie.bossFlinchScale = (phase === 'meeting' || phase === 'stunned' || memoWindup > 0) ? 0.18 : 0.55;

    // Tone-only boss bar state (zero instructional text above Dennis's health bar).
    const tone: 'guard' | 'warn' | 'exposed' = phase === 'stunned'
      ? 'exposed'
      : (phase === 'meeting' || memoWindup > 0)
        ? 'warn'
        : 'guard';
    zombie.bossBarState = { notice: '', tone };
  }

  const visible = (radius: number, includeBosses = false): Zombie[] => zombies.zombies.filter(z => z !== zombie && z.isAlive
    && (includeBosses || !z.type.boss)
    && z.position.distanceTo(zombie.position) <= radius
    && !zombie.wallBetween({ position: z.position, height: z.type.height }, colliders));

  function summonFallbackAdds(count: number): Zombie[] {
    if (getRules?.().bossFallbackAdds !== true || !rounds?.spawnBackup) return [];
    const added: Zombie[] = [];
    for (let i = 0; i < count; i++) {
      const z = rounds.spawnBackup('mallWalker', { ignoreQuota: true, noRewards: true });
      if (!z) break;
      added.push(z);
    }
    return added;
  }

  // --- Employee of the Quarter Tethers ---------------------------------------

  function tetherEmployee(emp: Zombie): boolean {
    if (!emp || emp === zombie || emp.type.boss || !emp.isAlive) return false;
    const existing = tethered.get(emp);
    if (existing) {
      existing.remaining = Math.max(existing.remaining, tetherCfg.seconds);
      return false;
    }
    const badgeGroup = new THREE.Group();
    badgeGroup.name = 'managerEmployeeBadge';
    const plate1 = new THREE.Mesh(badgeGeo, badgeMat);
    const plate2 = new THREE.Mesh(badgeGeo, badgeMat);
    plate2.rotation.y = Math.PI * 0.5;
    const ring = new THREE.Mesh(badgeRingGeo, badgeRingMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = -0.22;
    badgeGroup.add(plate1, plate2, ring);
    fxGroup.add(badgeGroup);

    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.name = 'managerEmployeeTether';
    fxGroup.add(beamMesh);

    tethered.set(emp, { remaining: tetherCfg.seconds, badgeGroup, beamMesh });
    return true;
  }

  function untetherEmployee(emp: Zombie, { killed = false, source = null, weaponId = null }: { killed?: boolean; source?: string | null; weaponId?: string | null } = {}): void {
    const entry = tethered.get(emp);
    if (!entry) return;
    entry.badgeGroup.removeFromParent();
    entry.beamMesh.removeFromParent();
    tethered.delete(emp);

    if (killed && !disposed && zombie.isAlive && !(zombie.introTimer > 0)) {
      if (effects) {
        _vecA.copy(emp.position).setY(emp.position.y + 1.2);
        effects.splat(_vecA, UP, [0x4ef28a, 0xffe14d, 0xffffff], 22);
        _vecB.copy(zombie.position).setY(zombie.position.y + 1.35);
        effects.splat(_vecB, UP, [0x4ef28a, 0xff5d6c, 0xffffff], 26);
      }
      playCue('managerMoraleShock');
      moraleShockTimer = tetherCfg.shockSeconds;
      const chunk = zombie.maxHealth * tetherCfg.killChunkFraction;
      if (chunk > 0) {
        zombie.takeHit({
          damage: chunk,
          part: 'body',
          source: source ?? 'gun',
          weaponId: weaponId ?? null,
          mechanic: true,
        });
      }
      syncVisualState();
    }
  }

  function clearAllTethers(): void {
    for (const emp of [...tethered.keys()]) untetherEmployee(emp, { killed: false });
  }

  const offKill = events?.on?.('kill', ({ zombie: killedZ, source, weaponId }) => {
    if (disposed || !killedZ) return;
    const killed = killedZ as Zombie;
    if (tethered.has(killed)) {
      untetherEmployee(killed, { killed: true, source, weaponId });
    }
  }) ?? null;

  function updateTethers(dt: number): void {
    if (tethered.size === 0) return;
    managerModel.computeManagerUpperPartMatrix(zombie, zombie.position.y, tetherCfg.clipboardOffset, _clipMat);
    _vecA.setFromMatrixPosition(_clipMat);

    for (const [emp, entry] of [...tethered.entries()]) {
      if (!emp.isAlive || emp.removed || !zombies.zombies.includes(emp)) {
        untetherEmployee(emp, { killed: !emp.isAlive });
        continue;
      }
      entry.remaining -= dt;
      if (entry.remaining <= 1e-9) {
        untetherEmployee(emp, { killed: false });
        continue;
      }
      // Float & spin green overhead badge above the marked employee
      const bob = Math.sin(fxClock * 5.2 + emp.position.x) * 0.06;
      entry.badgeGroup.position.set(emp.position.x, emp.position.y + emp.type.height + 0.45 + bob, emp.position.z);
      entry.badgeGroup.rotation.y = fxClock * 2.8;

      // Connect green tether beam from Dennis's clipboard to the employee's chest
      _vecB.set(emp.position.x, emp.position.y + Math.min(1.25, emp.type.height * 0.68), emp.position.z);
      const dist = _vecA.distanceTo(_vecB);
      if (dist > 0.12) {
        entry.beamMesh.visible = true;
        entry.beamMesh.position.lerpVectors(_vecA, _vecB, 0.5);
        entry.beamMesh.lookAt(_vecB);
        const w = 0.8 + 0.35 * Math.sin(fxClock * 16);
        entry.beamMesh.scale.set(w, w, dist);
      } else {
        entry.beamMesh.visible = false;
      }
    }
  }

  // --- Mandatory Meeting & Breakable Whiteboard Cover ------------------------

  function release({ shatterBoard = false }: { shatterBoard?: boolean } = {}): void {
    for (const z of zombies.zombies) if (z.hold?.source === zombie) z.hold = null;
    if (shatterBoard) board.shatter();
    else board.hide();
    boardShattered = true;
    for (let i = 0; i < hinges.length; i++) hinges[i] = 0;
    zombie.damageTakenMultiplier = 1;
    syncExtraHitboxes();
  }

  function endMeeting(cancelled: boolean, { viaBoard = false, source = null, weaponId = null }: { viaBoard?: boolean; source?: string | null; weaponId?: string | null } = {}): void {
    if (phase !== 'meeting') return;
    const held = zombies.zombies.filter(z => z.hold?.source === zombie);
    release({ shatterBoard: cancelled });
    if (cancelled) {
      phase = 'stunned';
      left = cfg.stunSeconds;
      zombie.controlled = true;
      zombie.velocity.x = zombie.velocity.z = 0;
      if (viaBoard) {
        playCue('managerBoardShatter');
        if (effects) {
          effects.splat(board.root.position.clone().setY(board.root.position.y + 1.2), UP, [0xff3b4d, 0xffe14d, 0xf4eedc], 44);
        }
        const chunk = zombie.maxHealth * coverCfg.shatterChunkFraction;
        if (chunk > 0 && zombie.isAlive) {
          zombie.takeHit({
            damage: chunk,
            part: 'body',
            source: source ?? 'gun',
            weaponId: weaponId ?? null,
            mechanic: true,
          });
        }
      }
      // Demoralize nearby attendees (slow + brief stagger on board shatter; adds no buffs)
      const demoralized = new Set(held);
      for (const z of visible(cfg.radius)) demoralized.add(z);
      for (const z of demoralized) {
        if (!z.isAlive || z.type.boss) continue;
        z.applySlow(coverCfg.demoralizeSeconds, coverCfg.demoralizeSlowFraction, 'demoralized');
        if (viaBoard) {
          z.staggerAway(zombie.position, { seconds: coverCfg.demoralizeStunSeconds, knockback: 3.5, drag: 6 });
        }
      }
      onPhase('cancelled');
    } else {
      phase = 'chasing';
      zombie.controlled = false;
      for (const z of zombies.zombies) {
        if (z === zombie) continue;
        z.applyBuff(meetingSource, { seconds: cfg.buffSeconds, speed: cfg.speed, damage: cfg.damage });
      }
      onPhase('failed');
    }
    syncVisualState();
  }

  function classifyHinge(point: THREE.Vector3 | null): number {
    if (!point) return hinges.findIndex(hp => hp > 0);
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < hingeHitboxes.length; i++) {
      if (hinges[i] <= 0) continue;
      hingeHitboxes[i].box.clampPoint(point, _vecB);
      const d = _vecB.distanceToSquared(point);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  // --- Spinning Memo Volley --------------------------------------------------

  function fireMemoVolley(): void {
    const origin = zombie.position.clone();
    origin.y += 1.32;
    const baseDx = memoAim.x - origin.x;
    const baseDz = memoAim.z - origin.z;
    const baseLen = Math.hypot(baseDx, baseDz);
    if (baseLen < 0.01) return;
    const baseAngle = Math.atan2(baseDx, baseDz);
    const dy = (memoAim.y - origin.y) / baseLen;
    const count = zombie.enraged ? memoCfg.enragedCount : memoCfg.count;
    const halfSpread = memoCfg.spreadRadians * 0.5;

    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
      const angle = baseAngle + frac * halfSpread;
      const dir = new THREE.Vector3(Math.sin(angle), dy, Math.cos(angle)).normalize();
      const mesh = new THREE.Mesh(memoGeo, memoMat);
      mesh.rotation.x = Math.PI * 0.5;
      mesh.position.copy(origin);
      memoGroup.add(mesh);
      memos.push({
        position: origin.clone(),
        velocity: dir.multiplyScalar(memoCfg.speed),
        remaining: memoCfg.maxSeconds,
        spin: i * 0.9,
        mesh,
      });
    }
    playCue('managerMemoThrow', origin);
    effects?.splat(origin, UP, [0xff4d5a, 0xfff3d6, 0xffe14d], 14);
  }

  function updateMemos(dt: number): void {
    for (let i = memos.length - 1; i >= 0; i--) {
      const memo = memos[i];
      memo.remaining -= dt;
      memo.position.addScaledVector(memo.velocity, dt);
      memo.spin += dt * 18;
      memo.mesh.position.copy(memo.position);
      memo.mesh.rotation.set(Math.PI * 0.45 + Math.sin(memo.spin * 0.5) * 0.14, memo.spin, 0);

      const hitWall = colliders && overlapsSolid(memo.position, 0.10, 0.18, colliders, 0);
      const playerMidY = player.position.y + (player.height ?? 1.7) * 0.55;
      const hitPlayer = !state?.over
        && Math.hypot(memo.position.x - player.position.x, memo.position.z - player.position.z) <= memoCfg.hitRadius
        && Math.abs(memo.position.y - playerMidY) <= 0.95;

      if (hitPlayer) {
        const dx = zombie.position.x - player.position.x;
        const dz = zombie.position.z - player.position.z;
        const len = Math.hypot(dx, dz) || 1;
        events?.emit?.('playerHit', {
          zombie,
          damage: memoCfg.damage,
          source: 'memoVolley',
          attackerPosition: zombie.position.clone(),
          hitDirection: { x: dx / len, z: dz / len },
        });
        effects?.splat(memo.position, UP, [0xff4d5a, 0xfff3d6], 14);
      }
      if (hitPlayer || hitWall || memo.remaining <= 0) {
        memo.mesh.removeFromParent();
        memos.splice(i, 1);
      }
    }
  }

  function updateMemoVolley(dt: number): void {
    if (phase !== 'chasing' || zombie.speed <= 0) {
      if (memoWindup > 0) {
        memoWindup = 0;
        coord?.releaseCritical(zombie);
      }
      fanTelegraph.visible = false;
      return;
    }
    if (memoWindup > 0) {
      if (zombie.state !== 'chasing') {
        memoWindup = 0;
        fanTelegraph.visible = false;
        coord?.releaseCritical(zombie);
        return;
      }
      memoWindup -= dt;
      zombie.faceToward(memoAim, dt * 4);
      fanTelegraph.visible = true;
      fanTelegraph.position.set(zombie.position.x, zombie.position.y + 0.035, zombie.position.z);
      const aimAngle = Math.atan2(memoAim.x - zombie.position.x, memoAim.z - zombie.position.z);
      fanTelegraph.rotation.set(-Math.PI / 2, 0, aimAngle - Math.PI);
      const pulse = 0.5 + 0.5 * Math.sin(fxClock * 26);
      fanMat.opacity = 0.24 + 0.26 * pulse;
      if (memoWindup <= 1e-9) {
        memoWindup = 0;
        fanTelegraph.visible = false;
        memoIn = memoCfg.cooldownSeconds;
        coord?.releaseCritical(zombie);
        fireMemoVolley();
      }
      return;
    }
    fanTelegraph.visible = false;
    if (zombie.state !== 'chasing') return;
    memoIn -= dt * enrage.cooldownRate();
    if (memoIn > 0) return;
    const dist = zombie.position.distanceTo(player.position);
    if (dist < memoCfg.minRange || dist > memoCfg.maxRange || zombie.wallBetween(player, colliders)) {
      memoIn = 0.5;
      return;
    }
    if (coord && !coord.requestCritical(zombie, { kind: 'memoVolley', duration: memoCfg.windupSeconds + 0.35 })) {
      memoIn = 0.25;
      return;
    }
    const windupMul = zombie.enraged ? (zombie.type.enrage?.windupMultiplier ?? 0.85) : 1;
    memoWindup = Math.max(0.45, memoCfg.windupSeconds * windupMul);
    memoAim.copy(player.position);
    memoAim.y += (player.height ?? 1.7) * 0.55;
    playCue('managerMemoWindup');
  }

  // --- Hooks on Zombie -------------------------------------------------------

  zombie.updateExtraHitboxes = syncExtraHitboxes;

  zombie.onBeforeHit = ({ damage, part, source, weaponId, direction, point, mechanic }) => {
    if (disposed || !zombie.isAlive) return null;
    if (mechanic) return { damageMultiplier: 1, feedback: 'weakpoint' };

    const isPrecision = source === 'gun' || source === 'melee';

    // 1. Shootable red KPI magnet / easel-hinge weakpoints on the wheeled whiteboard
    if (part === 'weakpoint' && isPrecision && phase === 'meeting' && !boardShattered) {
      const idx = classifyHinge(point);
      if (idx >= 0 && hinges[idx] > 0) {
        if (effects && point) effects.splat(point, UP, [0xff3b4d, 0xffe14d, 0xffffff], 14);
        return {
          damageMultiplier: 0.5,
          feedback: 'weakpoint',
          onApplied: () => {
            if (disposed || !zombie.isAlive || phase !== 'meeting' || boardShattered || hinges[idx] <= 0) return;
            hinges[idx] -= damage;
            if (hinges[idx] <= 0) {
              hinges[idx] = 0;
              board.setHingeAlive(idx, false);
              playCue('managerHingeSnap');
              if (effects) {
                board.getHingeWorldMatrix(idx, _clipMat);
                _vecA.setFromMatrixPosition(_clipMat);
                effects.splat(_vecA, UP, [0xff3b4d, 0xffe14d, 0xffffff], 22);
              }
              syncExtraHitboxes();
              if (hinges.every(hp => hp <= 0)) {
                endMeeting(true, { viaBoard: true, source, weaponId });
              }
            }
          },
        };
      }
    }

    // 2. Exposed stagger bonus right after cancelling the meeting
    if (phase === 'stunned') {
      return { damageMultiplier: coverCfg.stunDamageMultiplier, feedback: 'exposed' };
    }

    // 3. Physical Whiteboard frontal cover during Mandatory Meeting (bypassed by flanking or headshots)
    if (phase === 'meeting' && !boardShattered && part === 'body' && isPrecision && direction && !(zombie.phaseShiftTimer > 0)) {
      const fx = -Math.sin(zombie.yaw);
      const fz = -Math.cos(zombie.yaw);
      const dLen = Math.hypot(direction.x, direction.z);
      if (dLen > 1e-4) {
        const frontDot = (-direction.x * fx + -direction.z * fz) / dLen;
        if (frontDot >= coverCfg.frontalCos) {
          if (effects && point) effects.splat(point, UP, [0xf4eedc, 0xc42838, 0xffffff], 8);
          return { damageMultiplier: coverCfg.frontalBodyMultiplier, feedback: 'guarded' };
        }
      }
    }

    // 4. Delegated-liability body armor while any Employee of the Quarter tether is alive
    if (tethered.size > 0 && part === 'body' && isPrecision && !(zombie.phaseShiftTimer > 0)) {
      if (effects && point) effects.splat(point, UP, [0x4ef28a, 0xffffff], 8);
      return { damageMultiplier: tetherCfg.armorBodyMultiplier, feedback: 'guarded' };
    }

    return null;
  };

  zombie.control = (dt, ctx) => {
    if (disposed || !zombie.isAlive) return false;
    if (phase !== 'chasing') {
      zombie.standStill(dt, ctx);
      if (phase === 'meeting') zombie.faceToward(player.position, dt);
      return true;
    }
    if (memoWindup > 0) {
      zombie.standStill(dt, ctx);
      zombie.faceToward(memoAim, dt * 4);
      return true;
    }
    return false;
  };

  syncVisualState();
  syncExtraHitboxes();

  const behavior: ManagerBehavior = {
    get phase() { return phase; },
    get hingeHitboxes() { return hingeHitboxes; },
    get hingesRemaining() { return hinges.filter(hp => hp > 0).length; },
    get tetheredEmployees() { return [...tethered.keys()]; },
    get memos() { return memos; },
    get memoWindup() { return memoWindup; },
    get whiteboard() { return board; },
    updateActiveEffects(dt) {
      if (disposed) return;
      fxClock += dt;
      updateMemos(dt);
      updateTethers(dt);
      board.sync(zombie.position, zombie.yaw, dt, fxClock);
      syncVisualState();
    },
    update(dt) {
      if (disposed) return;
      fxClock += dt;
      moraleShockTimer = Math.max(0, moraleShockTimer - dt);
      updateMemos(dt);
      updateTethers(dt);

      if (zombie.state === 'spawning') {
        syncVisualState();
        return;
      }
      enrage.update();

      if (phase === 'meeting') {
        left -= dt;
        board.sync(zombie.position, zombie.yaw, dt, fxClock, hinges.map(hp => hp > 0));
        syncExtraHitboxes();
        // Check damage first: an exact threshold on the last tick still cancels the meeting.
        if (healthAtStart - zombie.health + Number.EPSILON * zombie.maxHealth >= zombie.maxHealth * cfg.cancelFraction) {
          endMeeting(true, { viaBoard: false });
        } else if (left <= 1e-9) {
          endMeeting(false);
        }
        syncVisualState();
        return;
      }

      board.sync(zombie.position, zombie.yaw, dt, fxClock);

      if (phase === 'stunned') {
        left -= dt;
        if (left <= 1e-9) {
          phase = 'chasing';
          zombie.controlled = false;
        }
        syncVisualState();
        return;
      }

      if (threshold < cfg.thresholds.length && zombie.health <= zombie.maxHealth * cfg.thresholds[threshold]) {
        threshold += 1;
        phase = 'meeting';
        left = cfg.seconds;
        healthAtStart = zombie.health;
        memoWindup = 0;
        fanTelegraph.visible = false;
        coord?.releaseCritical(zombie);
        zombie.setState('chasing');
        zombie.velocity.x = zombie.velocity.z = 0;
        zombie.controlled = true;
        zombie.damageTakenMultiplier = cfg.damageTaken;

        const hingeMaxHp = Math.max(1, zombie.maxHealth * coverCfg.hingeHealthFraction);
        for (let i = 0; i < hinges.length; i++) hinges[i] = hingeMaxHp;
        boardShattered = false;

        const attendees = visible(cfg.radius);
        for (const z of attendees.length ? attendees : summonFallbackAdds(3)) z.applyHold(zombie, cfg.seconds);
        // Boss Rush: dispatch sprinting "Mandatory Overtime" interns who rush the player instead of standing still.
        if (getRules?.().bossArenaTwists === true && cfg.arenaInterns > 0) {
          for (const intern of summonFallbackAdds(cfg.arenaInterns)) {
            intern.applyBuff(internSource, { seconds: cfg.internBuffSeconds ?? 10, speed: cfg.internSpeed ?? 1.35 });
          }
        }
        board.show(zombie.position, zombie.yaw, [true, true, true]);
        playCue('managerMeetingCall');
        syncExtraHitboxes();
        syncVisualState();
        onPhase('meeting');
        return;
      }

      updateMemoVolley(dt);

      reportIn -= dt * enrage.cooldownRate();
      if (reportIn <= 1e-9) {
        reportIn += report.interval;
        const includeBosses = getRules?.().bossArenaTwists === true;
        const nearby = visible(report.radius, includeBosses)
          .sort((a, b) => a.position.distanceToSquared(zombie.position) - b.position.distanceToSquared(zombie.position))
          .slice(0, report.maxTargets);
        const targets = nearby.length ? nearby : summonFallbackAdds(2);
        let newlyLinked = 0;
        for (const z of targets) {
          z.applyBuff(reportSource, { seconds: report.seconds, speed: report.speed, allowBoss: includeBosses });
          if (!z.type.boss && tethered.size < tetherCfg.maxMarked) {
            if (tetherEmployee(z)) newlyLinked += 1;
          }
        }
        if (newlyLinked > 0) playCue('managerTetherLink');
        onPhase('report');
      }

      syncExtraHitboxes();
      syncVisualState();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      offKill?.();
      enrage.dispose();
      coord?.releaseOwner(zombie);
      release({ shatterBoard: false });
      clearAllTethers();
      for (const memo of memos) memo.mesh.removeFromParent();
      memos.length = 0;
      fanTelegraph.visible = false;
      fxGroup.removeFromParent();
      memoGroup.removeFromParent();
      board.dispose();
      badgeGeo.dispose();
      badgeMat.dispose();
      badgeRingGeo.dispose();
      badgeRingMat.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      memoGeo.dispose();
      memoMat.dispose();
      fanGeo.dispose();
      fanMat.dispose();
      badgeTex?.dispose?.();
      memoTex?.dispose?.();
      zombie.control = null;
      zombie.controlled = false;
      zombie.onBeforeHit = null;
      zombie.updateExtraHitboxes = null;
      zombie.bossBarState = null;
      zombie.managerExposed = false;
      zombie.managerTetherCount = 0;
    },
  };
  return behavior;
}
