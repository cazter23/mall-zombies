// =============================================================================
// THE ANCHOR TENANT (Broadcast Authority · Channel 86 — "Off Air"):
// Non-zombie eldritch raid-boss finale behavior. Replaces standard zombie
// chase/melee with:
//   - Smooth hovering orbit & elevation control (`zombie.control`)
//   - Clearance Rifts: procedural 1986 SMPTE test-pattern floor sigils that erupt
//   - Dead-Channel Bolts: spread volleys of geometric CRT energy projectiles
//   - Orbiting "Channel Relay" CRT Monitors (Phase 2 & 3): 3 floating 1986 CRT
//     TVs; during Signal Overload / Broadcast Beam windows, 1-2 light up hot
//     magenta/white and register as shootable weakpoints in `zombie.hitboxes`.
//     Shattering a glowing relay triggers "Dead-Air Backlash": ~9.5% instant HP
//     chunk, interrupts active beam/overload, and drops the monolith to eye-level
//     with its cracked core exposed (1.6x damage taken for ~2.6 s).
//   - Crisp Pillar-Cover Broadcast Beam (Phase 2+): ~1.2 s dual-rail lock-on
//     telegraph + crackling CRT hum + aperture halo + pillar-block sparks
//   - Spatial Blink + Jumpable Signal Nova (Phase 2+): telegraphed rift blink
//     that releases a true jumpable expanding neon static wave
//   - 3-Phase Escalation (66% -> Phase 2, 33% -> Phase 3) with armored phase
//     shifts and Mannequin manifestations
// =============================================================================

import * as THREE from 'three';
import { bossRush } from '../../config/bossRush.ts';
import type { AnchorTenantBossConfig, AnchorTenantRelaysConfig } from '../../config/bosses.ts';
import { anchorTenantLook } from '../../config/anchorTenantLook.js';
import type { BossBehavior, BossBehaviorOptions } from '../../game/bossDirector.ts';
import type { ColliderList } from '../../player/vault.ts';
import { overlapsSolid } from '../../world/collision.ts';
import type { Zombie, ZombieHitbox } from '../zombie.ts';
import type { ZombieManagerPlayer } from '../zombieManager.ts';
import {
  createRiftSigilTexture,
  createBeamHaloTexture,
  createNovaRingTexture,
} from './anchorTenantArt.js';

export type AnchorRelayState = 'idle' | 'active' | 'shattered';

export interface AnchorRelayHitbox extends ZombieHitbox {
  kind: 'crtRelay';
  relayIndex: number;
}

export interface AnchorRelay {
  index: number;
  baseAngle: number;
  angle: number;
  localPos: THREE.Vector3;
  worldPos: THREE.Vector3;
  state: AnchorRelayState;
  hp: number;
  maxHp: number;
  respawnTimer: number;
  tetherMesh: THREE.Mesh;
  hitbox: AnchorRelayHitbox;
}

export interface AnchorRift {
  pos: THREE.Vector3;
  age: number;
  chargeSeconds: number;
  eruptSeconds: number;
  erupted: boolean;
  hitPlayer: boolean;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  pillarMesh: THREE.Mesh;
  pillarMat: THREE.MeshBasicMaterial;
}

export interface AnchorBolt {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

export interface AnchorNova {
  origin: THREE.Vector3;
  radius: number;
  startRadius: number;
  maxRadius: number;
  speed: number;
  ringWidth: number;
  jumpClearanceY: number;
  damaging: boolean;
  hitPlayer: boolean;
  age: number;
  duration: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  crestMesh: THREE.Mesh | null;
  crestMat: THREE.MeshBasicMaterial | null;
}

interface AnchorBeamState {
  phase: 'telegraph' | 'sweep';
  timer: number;
  duration: number;
  yaw: number;
  pitch: number;
  tickTimer: number;
}

interface AnchorBlinkState {
  timer: number;
  dest: THREE.Vector3;
  markerMesh: THREE.Mesh;
  markerMat: THREE.MeshBasicMaterial;
}

interface AnchorTenantZombie extends Zombie {
  type: AnchorTenantBossConfig;
  eldritchPhase: number;
  eldritchCast: boolean;
  enraged: boolean;
  anchorBacklash: boolean;
  anchorRelays: AnchorRelay[] | null;
}

interface AnchorTenantPlayer extends ZombieManagerPlayer {}

/** The behaviour handle returned by createAnchorTenantBehavior. */
export interface AnchorTenantBehavior extends BossBehavior {
  readonly phase: number;
  readonly rifts: AnchorRift[];
  readonly bolts: AnchorBolt[];
  readonly novas: AnchorNova[];
  readonly relays: AnchorRelay[];
  readonly beamActive: boolean;
  readonly backlashActive: boolean;
  readonly surfaceSpeed: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const ray = new THREE.Ray();
const rayHit = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
const tmpVec = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpClamp = new THREE.Vector3();

// Open Atrium bounds for smooth court hovering (clear of perimeter walls & fountain center).
const ATRIUM_BOUNDS = { minX: 11.2, maxX: 28.8, minZ: 10.2, maxZ: 27.6 };
const FOUNTAIN = { x: 20.0, z: 18.6, clearRadius: 3.7 };

function lineBlocked(from: THREE.Vector3, to: THREE.Vector3, colliders: ColliderList): boolean {
  tmpDir.subVectors(to, from);
  const dist = tmpDir.length();
  if (dist < 1e-4) return false;
  tmpDir.divideScalar(dist);
  ray.origin.copy(from);
  ray.direction.copy(tmpDir);
  for (const box of colliders) {
    if (box.ignoreShots || box.containsPoint(from)) continue;
    if (ray.intersectBox(box, rayHit) && rayHit.distanceTo(from) < dist) return true;
  }
  return false;
}

function raycastDistance(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number, colliders: ColliderList): number {
  ray.origin.copy(origin);
  ray.direction.copy(dir);
  let best = maxDist;
  for (const box of colliders) {
    if (box.ignoreShots || box.containsPoint(origin)) continue;
    if (ray.intersectBox(box, rayHit)) {
      const d = rayHit.distanceTo(origin);
      if (d < best) best = d;
    }
  }
  return best;
}

export function createAnchorTenantBehavior(options: BossBehaviorOptions): AnchorTenantBehavior {
  const {
    scene, colliders, rounds, map, events, effects, sound, getRules, onPhase,
  } = options;
  const zombie = options.zombie as AnchorTenantZombie;
  const player = options.player as AnchorTenantPlayer;
  const cfg = zombie.type;
  const riftCfg = cfg.rifts;
  const boltCfg = cfg.bolts;
  const beamCfg = cfg.beam;
  const blinkCfg = cfg.blink;
  const hoverCfg = cfg.hover;

  // Channel Relay & Dead-Air Backlash tuning (reads from zombie.type.relays with clean defaults)
  const rawRelays: Partial<AnchorTenantRelaysConfig & { orbitRadius?: number }> = cfg.relays ?? {};
  const relayCfg: AnchorTenantRelaysConfig & { orbitRadius: number } = {
    count: 3,
    minPhase: 2,
    orbitRadius: anchorTenantLook.subMonitors.orbitRadius * 1.12,
    orbitSpeed: 0.72,
    verticalSpread: 0.42,
    hitboxHalfSize: [0.38, 0.32, 0.38],
    healthFraction: 0.025,
    respawnSeconds: 14.0,
    overloadWindowSeconds: 4.0,
    overloadCooldownSeconds: 8.5,
    backlashChunkFraction: 0.095,
    backlashSeconds: 2.6,
    backlashDamageMultiplier: 1.6,
    weakpointDamageMultiplier: 1.35,
    ...rawRelays,
  };

  // Dual-rail Broadcast Beam telegraph duration (~1.2 s) & Jumpable Signal Nova defaults
  const beamTelegraphSeconds = beamCfg.dualRailTelegraphSeconds ?? Math.max(1.2, beamCfg.telegraphSeconds ?? 1.2);
  const novaStartRadius = blinkCfg.novaStartRadius ?? 0.65;
  const novaSpeed = blinkCfg.novaSpeed ?? 7.2;
  const novaRingWidth = blinkCfg.novaRingWidth ?? 0.78;
  const novaJumpClearanceY = blinkCfg.novaJumpClearanceY ?? 0.48;

  zombie.eldritchPhase = 1;
  zombie.eldritchCast = false;
  zombie.enraged = false;
  zombie.controlled = true;
  zombie.anchorBacklash = false;

  let disposed = false;
  let phase = 1;
  let orbitAngle = Math.atan2(zombie.position.z - FOUNTAIN.z, zombie.position.x - FOUNTAIN.x);
  let orbitDir = 1;
  let riftCooldown = riftCfg.initialCooldownSeconds;
  let boltCooldown = boltCfg.initialCooldownSeconds;
  let boltWindup = 0;
  let beamCooldown = beamCfg.initialCooldownSeconds;
  let blinkCooldown = blinkCfg.initialCooldownSeconds;
  let relayOverloadCooldown = 3.2;
  let relayOverloadTimer = 0;
  let backlashTimer = 0;
  let relayClock = 0;
  let beamSparkTimer = 0;
  let beamHaloSpin = 0;
  let activeBeam: AnchorBeamState | null = null;
  let activeBlink: AnchorBlinkState | null = null;

  const rifts: AnchorRift[] = [];
  const bolts: AnchorBolt[] = [];
  const novas: AnchorNova[] = [];

  // Shared disposable geometries/materials/textures for eldritch FX
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const keepGeo = <T extends THREE.BufferGeometry>(g: T): T => (ownedGeos.push(g), g);
  const keepMat = <T extends THREE.Material>(m: T): T => (ownedMats.push(m), m);
  const keepTex = <T extends THREE.Texture>(t: T | null): T | null => (t ? (ownedTexs.push(t), t) : null);

  const riftSigilTex = keepTex<THREE.CanvasTexture>(createRiftSigilTexture());
  const beamHaloTex = keepTex<THREE.CanvasTexture>(createBeamHaloTexture());
  const novaRingTex = keepTex<THREE.CanvasTexture>(createNovaRingTexture());

  const fxRoot = new THREE.Group();
  fxRoot.name = 'anchorTenantFx';
  fxRoot.userData.dynamic = true;
  scene.add(fxRoot);

  const riftRingGeo = keepGeo(new THREE.RingGeometry(riftCfg.radius * 0.84, riftCfg.radius, 28));
  riftRingGeo.rotateX(-Math.PI / 2);
  const riftCoreGeo = keepGeo(new THREE.CircleGeometry(riftCfg.radius * 0.85, 24));
  riftCoreGeo.rotateX(-Math.PI / 2);
  const riftPillarGeo = keepGeo(new THREE.CylinderGeometry(riftCfg.radius * 0.55, riftCfg.radius * 0.85, 7.5, 16, 1, true));
  const boltGeo = keepGeo(new THREE.OctahedronGeometry(0.24, 0));
  const novaGeo = keepGeo(new THREE.RingGeometry(0.75, 1.0, 32));
  novaGeo.rotateX(-Math.PI / 2);
  const novaCrestGeo = keepGeo(new THREE.CylinderGeometry(1.0, 1.0, 0.36, 32, 1, true));
  const blinkGeo = keepGeo(new THREE.CylinderGeometry(0.9, 1.2, 4.2, 16, 1, true));

  // Reusable Broadcast Beam meshes (aligned along +Z from origin so `lookAt` aims cleanly)
  const beamGeo = keepGeo(new THREE.CylinderGeometry(0.18, 0.24, 1, 12, 1, true));
  beamGeo.translate(0, 0.5, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = keepMat(new THREE.MeshBasicMaterial({
    color: beamCfg.color, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  }));
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.name = 'anchorBroadcastBeam';
  beamMesh.visible = false;
  fxRoot.add(beamMesh);

  const beamCoreMat = keepMat(new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  }));
  const beamCoreMesh = new THREE.Mesh(beamGeo, beamCoreMat);
  beamCoreMesh.visible = false;
  fxRoot.add(beamCoreMesh);

  // Dual-rail lock-on telegraph rails (pinch inward from left/right onto target sightline)
  const railGeo = keepGeo(new THREE.CylinderGeometry(0.045, 0.045, 1, 8, 1, true));
  railGeo.translate(0, 0.5, 0);
  railGeo.rotateX(Math.PI / 2);
  const railMat = keepMat(new THREE.MeshBasicMaterial({
    color: beamCfg.telegraphColor, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  }));
  const railLeftMesh = new THREE.Mesh(railGeo, railMat);
  railLeftMesh.name = 'anchorBeamRailLeft';
  railLeftMesh.visible = false;
  const railRightMesh = new THREE.Mesh(railGeo, railMat);
  railRightMesh.name = 'anchorBeamRailRight';
  railRightMesh.visible = false;
  fxRoot.add(railLeftMesh, railRightMesh);

  // Broadcast Beam Halo at CRT eye aperture & pillar-block impact flare
  const haloGeo = keepGeo(new THREE.PlaneGeometry(1.9, 1.9));
  const beamHaloMat = keepMat(new THREE.MeshBasicMaterial({
    color: beamHaloTex ? 0xffffff : beamCfg.telegraphColor,
    map: beamHaloTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  }));
  const beamHaloMesh = new THREE.Mesh(haloGeo, beamHaloMat);
  beamHaloMesh.name = 'anchorBeamHalo';
  beamHaloMesh.visible = false;
  fxRoot.add(beamHaloMesh);

  const impactFlareMat = keepMat(new THREE.MeshBasicMaterial({
    color: beamHaloTex ? 0xffffff : beamCfg.color,
    map: beamHaloTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  }));
  const beamImpactMesh = new THREE.Mesh(haloGeo, impactFlareMat);
  beamImpactMesh.name = 'anchorBeamImpact';
  beamImpactMesh.visible = false;
  fxRoot.add(beamImpactMesh);

  // Energy tethers linking active CRT Relays to the monolith's central CRT eye
  const tetherGeo = keepGeo(new THREE.CylinderGeometry(0.036, 0.036, 1, 6, 1, true));
  tetherGeo.translate(0, 0.5, 0);
  tetherGeo.rotateX(Math.PI / 2);
  const tetherMat = keepMat(new THREE.MeshBasicMaterial({
    color: 0xff2ea6, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));

  // --- Orbiting "Channel Relay" CRT Monitors (3 relays shared with anchorTenantModel) ---
  const relayCount = relayCfg.count;
  const relays: AnchorRelay[] = Array.from({ length: relayCount }, (_, i) => {
    const baseAngle = (i / relayCount) * Math.PI * 2;
    const tetherMesh = new THREE.Mesh(tetherGeo, tetherMat);
    tetherMesh.visible = false;
    fxRoot.add(tetherMesh);
    return {
      index: i,
      baseAngle,
      angle: baseAngle,
      localPos: new THREE.Vector3(
        Math.cos(baseAngle) * relayCfg.orbitRadius,
        0,
        Math.sin(baseAngle) * relayCfg.orbitRadius,
      ),
      worldPos: new THREE.Vector3(),
      state: 'idle',
      hp: Math.max(1, zombie.maxHealth * relayCfg.healthFraction),
      maxHp: Math.max(1, zombie.maxHealth * relayCfg.healthFraction),
      respawnTimer: 0,
      tetherMesh,
      hitbox: {
        part: 'weakpoint',
        kind: 'crtRelay',
        relayIndex: i,
        box: new THREE.Box3(),
      },
    };
  });
  zombie.anchorRelays = relays;

  function setExtraHitboxActive(hb: ZombieHitbox, active: boolean): void {
    const idx = zombie.hitboxes.indexOf(hb);
    if (active && idx < 0) zombie.hitboxes.push(hb);
    else if (!active && idx >= 0) zombie.hitboxes.splice(idx, 1);
  }

  function eyeOrigin(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(zombie.position.x, zombie.position.y + anchorTenantLook.hoverY, zombie.position.z);
  }

  function hasActiveRelay(): boolean {
    return relays.some((r) => r.state === 'active');
  }

  function syncBossBarState(): void {
    const tone: 'guard' | 'warn' | 'exposed' = backlashTimer > 0
      ? 'exposed'
      : (activeBeam || activeBlink || hasActiveRelay())
        ? 'warn'
        : 'guard';
    zombie.bossBarState = { notice: '', tone };
  }

  function syncExtraHitboxes(baseY = zombie.position.y): void {
    const alive = !disposed && zombie.isAlive;
    const cosY = Math.cos(zombie.yaw);
    const sinY = Math.sin(zombie.yaw);
    const [hx, hy, hz] = relayCfg.hitboxHalfSize;
    const eye = eyeOrigin(tmpVec);

    for (const r of relays) {
      r.worldPos.set(
        zombie.position.x + r.localPos.x * cosY + r.localPos.z * sinY,
        baseY + anchorTenantLook.hoverY + r.localPos.y,
        zombie.position.z - r.localPos.x * sinY + r.localPos.z * cosY,
      );
      const isWeakpoint = alive && r.state === 'active' && backlashTimer <= 0;
      if (isWeakpoint) {
        r.hitbox.box.min.set(r.worldPos.x - hx, r.worldPos.y - hy, r.worldPos.z - hz);
        r.hitbox.box.max.set(r.worldPos.x + hx, r.worldPos.y + hy, r.worldPos.z + hz);
        const dist = r.worldPos.distanceTo(eye);
        r.tetherMesh.visible = dist > 0.1;
        if (r.tetherMesh.visible) {
          r.tetherMesh.position.copy(r.worldPos);
          r.tetherMesh.lookAt(eye);
          r.tetherMesh.scale.set(1, 1, dist);
        }
      } else {
        r.tetherMesh.visible = false;
      }
      setExtraHitboxActive(r.hitbox, isWeakpoint);
    }
  }

  function activateRelays(count = 1, duration = relayCfg.overloadWindowSeconds): number {
    if (phase < relayCfg.minPhase || backlashTimer > 0 || !zombie.isAlive) return 0;
    let activated = 0;
    const desired = Math.min(count, relayCount);
    // Count already-active relays first
    for (const r of relays) {
      if (r.state === 'active') activated++;
    }
    for (const r of relays) {
      if (activated >= desired) break;
      if (r.state === 'idle') {
        r.state = 'active';
        r.maxHp = Math.max(1, zombie.maxHealth * relayCfg.healthFraction);
        r.hp = r.maxHp;
        activated++;
      }
    }
    if (activated > 0) {
      relayOverloadTimer = Math.max(relayOverloadTimer, duration);
      syncExtraHitboxes();
      syncBossBarState();
    }
    return activated;
  }

  function deactivateActiveRelays(): void {
    for (const r of relays) {
      if (r.state === 'active') r.state = 'idle';
      r.tetherMesh.visible = false;
    }
    relayOverloadTimer = 0;
    syncExtraHitboxes();
  }

  function hideBeamVisuals(): void {
    beamMesh.visible = false;
    beamCoreMesh.visible = false;
    railLeftMesh.visible = false;
    railRightMesh.visible = false;
    beamHaloMesh.visible = false;
    beamImpactMesh.visible = false;
  }

  function triggerDeadAirBacklash(relay: AnchorRelay, triggerSource: string | undefined, triggerWeaponId: string | null | undefined): void {
    if (disposed || !zombie.isAlive) return;
    relay.state = 'shattered';
    relay.respawnTimer = relayCfg.respawnSeconds;
    relay.tetherMesh.visible = false;

    // Interrupt active overload, Broadcast Beam, bolts, or blink
    for (const r of relays) {
      if (r !== relay && r.state === 'active') r.state = 'idle';
      r.tetherMesh.visible = false;
    }
    relayOverloadTimer = 0;
    boltWindup = 0;
    if (activeBeam) {
      activeBeam = null;
      hideBeamVisuals();
      beamCooldown = Math.max(beamCooldown, beamCfg.cooldownSeconds * 0.75);
    }
    if (activeBlink) {
      activeBlink.markerMesh.removeFromParent();
      activeBlink.markerMat.dispose();
      activeBlink = null;
    }
    zombie.eldritchCast = false;

    backlashTimer = relayCfg.backlashSeconds;
    zombie.anchorBacklash = true;
    zombie.velocity.set(0, 0, 0);

    effects?.splat(relay.worldPos.clone(), UP, [0xff2ea6, 0x3ef2ff, 0xffffff], 48);
    effects?.splat(eyeOrigin(), UP, [0xff2ea6, 0xffffff, 0xb05cff], 36);
    sound?.play?.('crtRelayShatter');

    const chunk = zombie.maxHealth * relayCfg.backlashChunkFraction;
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
    syncBossBarState();
  }

  function classifyRelayHit(point: THREE.Vector3 | null | undefined): AnchorRelay | null {
    let best: AnchorRelay | null = null;
    let bestDist = Infinity;
    for (const r of relays) {
      if (r.state !== 'active') continue;
      if (!point) return r;
      r.hitbox.box.clampPoint(point, tmpClamp);
      const d = tmpClamp.distanceToSquared(point);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  zombie.updateExtraHitboxes = syncExtraHitboxes;
  zombie.onBeforeHit = ({ damage, part, source, weaponId, point, mechanic }) => {
    if (disposed || !zombie.isAlive) return null;
    if (mechanic) return { damageMultiplier: 1, feedback: 'weakpoint' };

    const isPrecision = source === 'gun' || source === 'melee';
    if (part === 'weakpoint' && isPrecision && backlashTimer <= 0) {
      const relay = classifyRelayHit(point);
      if (relay) {
        if (effects && point) effects.splat(point, UP, [0xff2ea6, 0x3ef2ff, 0xffffff], 14);
        return {
          damageMultiplier: relayCfg.weakpointDamageMultiplier,
          feedback: 'weakpoint',
          onApplied: () => {
            if (disposed || !zombie.isAlive || relay.state !== 'active') return;
            relay.hp -= damage;
            if (relay.hp <= 0) triggerDeadAirBacklash(relay, source, weaponId);
          },
        };
      }
    }

    if (backlashTimer > 0) {
      return { damageMultiplier: relayCfg.backlashDamageMultiplier, feedback: 'exposed' };
    }
    return null;
  };

  function cooldownRate(): number {
    return phase >= 3 ? (cfg.enrage?.cooldownRate ?? 1.4) : phase === 2 ? 1.15 : 1.0;
  }

  function triggerNovaRing(
    pos: THREE.Vector3,
    hex: number,
    maxRadius = blinkCfg.novaRadius,
    {
      duration = null,
      damaging = false,
      speed = novaSpeed,
      startRadius = novaStartRadius,
    }: { duration?: number | null; damaging?: boolean; speed?: number; startRadius?: number } = {},
  ): void {
    const effDuration = duration ?? Math.max(0.35, (maxRadius - startRadius) / Math.max(0.5, speed));
    const mat = new THREE.MeshBasicMaterial({
      color: novaRingTex ? 0xffffff : hex,
      map: novaRingTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(novaGeo, mat);
    mesh.position.set(pos.x, pos.y + 0.08, pos.z);
    mesh.scale.set(startRadius, 1, startRadius);
    fxRoot.add(mesh);

    let crestMesh: THREE.Mesh | null = null;
    let crestMat: THREE.MeshBasicMaterial | null = null;
    if (damaging) {
      crestMat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      crestMesh = new THREE.Mesh(novaCrestGeo, crestMat);
      crestMesh.position.set(pos.x, pos.y + 0.20, pos.z);
      crestMesh.scale.set(startRadius, 1, startRadius);
      fxRoot.add(crestMesh);
    }

    novas.push({
      origin: pos.clone(),
      radius: startRadius,
      startRadius,
      maxRadius,
      speed,
      ringWidth: novaRingWidth,
      jumpClearanceY: novaJumpClearanceY,
      damaging,
      hitPlayer: false,
      age: 0,
      duration: effDuration,
      mesh,
      mat,
      crestMesh,
      crestMat,
    });
  }

  function spawnMannequins(count: number): void {
    if (!rounds?.spawnBackup) return;
    for (let i = 0; i < count; i++) {
      rounds.spawnBackup(cfg.summons.type, { ignoreQuota: true, noRewards: true });
    }
  }

  function enterPhase(nextPhase: number, phaseEvent: string): void {
    phase = nextPhase;
    zombie.eldritchPhase = nextPhase;
    if (nextPhase >= 3) zombie.enraged = true;
    const shiftSeconds = getRules?.()?.bossPhaseShiftSeconds || cfg.phaseShiftSeconds || 0;
    if (shiftSeconds > 0) {
      zombie.phaseShiftTimer = Math.max(zombie.phaseShiftTimer ?? 0, shiftSeconds);
    }
    // Cancel active casts & backlash cleanly on phase transition
    boltWindup = 0;
    backlashTimer = 0;
    zombie.anchorBacklash = false;
    deactivateActiveRelays();
    if (activeBeam) { activeBeam = null; hideBeamVisuals(); }
    if (activeBlink) {
      activeBlink.markerMesh.removeFromParent();
      activeBlink.markerMat.dispose();
      activeBlink = null;
    }
    zombie.eldritchCast = false;

    // Reform any shattered relays on phase shift so Phase 3 starts fresh
    for (const r of relays) {
      r.state = 'idle';
      r.respawnTimer = 0;
      r.maxHp = Math.max(1, zombie.maxHealth * relayCfg.healthFraction);
      r.hp = r.maxHp;
    }

    const origin = eyeOrigin();
    effects?.splat(origin, UP, cfg.splatColors, 72);
    triggerNovaRing(zombie.position, nextPhase >= 3 ? 0xff2ea6 : 0x3ef2ff, 5.4, { duration: 0.9, damaging: false });
    sound?.play?.('broadcastHijack');
    spawnMannequins(nextPhase >= 3 ? cfg.summons.phase3Count : cfg.summons.phase2Count);
    syncExtraHitboxes();
    syncBossBarState();
    onPhase?.(phaseEvent);
  }

  function spawnRiftAt(x: number, y: number, z: number): void {
    const ringMat = new THREE.MeshBasicMaterial({
      color: riftCfg.color, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: riftSigilTex ? 0xffffff : riftCfg.coreColor,
      map: riftSigilTex,
      transparent: true,
      opacity: riftSigilTex ? 0.55 : 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const pillarMat = new THREE.MeshBasicMaterial({
      color: riftCfg.color, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    const ringMesh = new THREE.Mesh(riftRingGeo, ringMat);
    ringMesh.position.set(x, y + 0.04, z);
    const coreMesh = new THREE.Mesh(riftCoreGeo, coreMat);
    coreMesh.position.set(x, y + 0.035, z);
    coreMesh.scale.set(0.15, 1, 0.15);
    const pillarMesh = new THREE.Mesh(riftPillarGeo, pillarMat);
    pillarMesh.position.set(x, y + 3.75, z);
    pillarMesh.visible = false;
    fxRoot.add(ringMesh, coreMesh, pillarMesh);
    rifts.push({
      pos: new THREE.Vector3(x, y, z),
      age: 0,
      chargeSeconds: phase >= 3 ? riftCfg.phase3ChargeSeconds : riftCfg.chargeSeconds,
      eruptSeconds: riftCfg.eruptSeconds,
      erupted: false,
      hitPlayer: false,
      ringMesh, ringMat, coreMesh, coreMat, pillarMesh, pillarMat,
    });
  }

  function hitMeta(origin: THREE.Vector3 | null | undefined): {
    attackerPosition: { x: number; z: number };
    hitDirection: { x: number; z: number } | null;
  } {
    const pos = origin ?? zombie.position;
    let dx = pos.x - player.position.x;
    let dz = pos.z - player.position.z;
    let len = Math.hypot(dx, dz);
    if (len <= 1e-4 && pos !== zombie.position) {
      dx = zombie.position.x - player.position.x;
      dz = zombie.position.z - player.position.z;
      len = Math.hypot(dx, dz);
    }
    return {
      attackerPosition: { x: pos.x, z: pos.z },
      hitDirection: len > 1e-4 ? { x: dx / len, z: dz / len } : null,
    };
  }

  function floorUnder(cx: number, cy: number, cz: number): { x: number; y: number; z: number } | null {
    const margin = riftCfg.radius * 0.45;
    let bestY = -Infinity;
    for (const box of colliders) {
      if (box.ignoreShots) continue;
      if (box.max.y > cy + 0.5 || box.max.y < -0.2) continue;
      if (cx - margin < box.min.x || cx + margin > box.max.x) continue;
      if (cz - margin < box.min.z || cz + margin > box.max.z) continue;
      if (box.max.y > bestY) bestY = box.max.y;
    }
    if (!Number.isFinite(bestY)) return null;
    tmpVec.set(cx, bestY, cz);
    if (overlapsSolid(tmpVec, riftCfg.radius * 0.65, 0.25, colliders, 0)) return null;
    return { x: cx, y: bestY, z: cz };
  }

  function resolveRiftSpot(x: number, targetY: number, z: number): { x: number; y: number; z: number } | null {
    const inAtrium = map?.arena === bossRush.stage.id;
    let cx = inAtrium ? Math.max(ATRIUM_BOUNDS.minX, Math.min(ATRIUM_BOUNDS.maxX, x)) : x;
    let cz = inAtrium ? Math.max(ATRIUM_BOUNDS.minZ, Math.min(ATRIUM_BOUNDS.maxZ, z)) : z;
    const direct = floorUnder(cx, targetY, cz);
    if (direct) return direct;
    if (inAtrium) {
      const fx = cx - FOUNTAIN.x;
      const fz = cz - FOUNTAIN.z;
      const fDist = Math.hypot(fx, fz);
      if (fDist < FOUNTAIN.clearRadius + 0.4) {
        const angle = fDist > 1e-4 ? Math.atan2(fz, fx) : orbitAngle;
        cx = FOUNTAIN.x + Math.cos(angle) * (FOUNTAIN.clearRadius + 0.8);
        cz = FOUNTAIN.z + Math.sin(angle) * (FOUNTAIN.clearRadius + 0.8);
        const pushed = floorUnder(cx, 0.2, cz);
        if (pushed) return pushed;
      }
      if (targetY > 1.0) {
        const ground = floorUnder(cx, 0.2, cz);
        if (ground) return ground;
      }
    }
    return null;
  }

  function castClearanceRifts(): void {
    const count = riftCfg.countByPhase[Math.min(phase - 1, riftCfg.countByPhase.length - 1)] ?? 1;
    const baseX = player.position.x + (player.velocity?.x ?? 0) * riftCfg.leadSeconds;
    const baseZ = player.position.z + (player.velocity?.z ?? 0) * riftCfg.leadSeconds;
    const y = player.position.y;
    for (let i = 0; i < count; i++) {
      let rx = baseX;
      let rz = baseZ;
      if (i > 0) {
        const a = (i / (count - 1)) * Math.PI + orbitAngle;
        rx += Math.cos(a) * 3.2;
        rz += Math.sin(a) * 3.2;
      }
      const spot = resolveRiftSpot(rx, y, rz)
        ?? (i === 0 ? resolveRiftSpot(player.position.x, y, player.position.z) : null);
      if (spot) spawnRiftAt(spot.x, spot.y, spot.z);
    }
    if (phase >= relayCfg.minPhase && relayOverloadCooldown <= 0) {
      relayOverloadCooldown = relayCfg.overloadCooldownSeconds;
      activateRelays(phase >= 3 ? 2 : 1, relayCfg.overloadWindowSeconds);
    }
    sound?.play?.('voidRiftCharge');
  }

  function fireDeadChannelBolts(): void {
    const origin = eyeOrigin();
    const target = new THREE.Vector3(player.position.x, player.position.y + 1.15, player.position.z);
    const toPlayer = target.sub(origin);
    const len = toPlayer.length();
    if (len < 1e-4) return;
    toPlayer.divideScalar(len);
    const baseYaw = Math.atan2(toPlayer.x, toPlayer.z);
    const flatLen = Math.hypot(toPlayer.x, toPlayer.z);
    const pitch = Math.atan2(toPlayer.y, Math.max(0.001, flatLen));
    const count = boltCfg.countByPhase[Math.min(phase - 1, boltCfg.countByPhase.length - 1)] ?? 3;
    const half = (count - 1) / 2;

    for (let i = 0; i < count; i++) {
      const yaw = baseYaw + (i - half) * boltCfg.spreadRadians;
      const cosP = Math.cos(pitch);
      const vel = new THREE.Vector3(
        Math.sin(yaw) * cosP * boltCfg.speed,
        Math.sin(pitch) * boltCfg.speed,
        Math.cos(yaw) * cosP * boltCfg.speed,
      );
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? boltCfg.color : boltCfg.coreColor,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(boltGeo, mat);
      mesh.position.copy(origin);
      fxRoot.add(mesh);
      bolts.push({ pos: origin.clone(), vel, age: 0, mesh, mat });
    }
    effects?.splat(origin, UP, [boltCfg.color, boltCfg.coreColor], 20);
    sound?.play?.('voidRiftBurst');
  }

  function startBroadcastBeam(): void {
    const origin = eyeOrigin();
    const tx = player.position.x - origin.x;
    const ty = player.position.y + 1.05 - origin.y;
    const tz = player.position.z - origin.z;
    const yaw = Math.atan2(tx, tz);
    const pitch = Math.atan2(ty, Math.max(0.01, Math.hypot(tx, tz)));
    activeBeam = {
      phase: 'telegraph',
      timer: beamTelegraphSeconds,
      duration: beamTelegraphSeconds,
      yaw,
      pitch,
      tickTimer: 0,
    };
    beamSparkTimer = 0;
    // Light up Channel Relay weakpoint(s) so players can either take pillar cover OR shatter a relay for Dead-Air Backlash!
    activateRelays(phase >= 3 ? 2 : 1, beamTelegraphSeconds + beamCfg.sweepSeconds + 0.4);
    sound?.play?.('crtBeamCharge');
    syncBossBarState();
  }

  function pickBlinkDestination(): THREE.Vector3 {
    const inAtrium = map?.arena === bossRush.stage.id;
    const pool = inAtrium
      ? blinkCfg.spots.map((s) => new THREE.Vector3(s[0], s[1], s[2]))
      : [
          player.position.clone().add(new THREE.Vector3(8, 0, 0)),
          player.position.clone().add(new THREE.Vector3(-8, 0, 0)),
          player.position.clone().add(new THREE.Vector3(0, 0, 8)),
        ];
    let best = pool[0];
    let bestScore = -Infinity;
    for (const spot of pool) {
      const fromSelf = spot.distanceTo(zombie.position);
      const fromPlayer = spot.distanceTo(player.position);
      if (fromSelf < 4) continue;
      // Favor dramatic mid-range vantages (~9–15 m from player) far from current spot
      const score = fromSelf * 0.7 - Math.abs(fromPlayer - 11) * 0.9;
      if (score > bestScore) { bestScore = score; best = spot; }
    }
    return best.clone();
  }

  function startSpatialBlink(): void {
    const dest = pickBlinkDestination();
    const markerMat = new THREE.MeshBasicMaterial({
      color: blinkCfg.color, transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    const markerMesh = new THREE.Mesh(blinkGeo, markerMat);
    markerMesh.position.set(dest.x, dest.y + 2.1, dest.z);
    fxRoot.add(markerMesh);
    activeBlink = { timer: blinkCfg.telegraphSeconds, dest, markerMesh, markerMat };
    sound?.play?.('voidBlink');
    syncBossBarState();
  }

  function executeBlink(dest: THREE.Vector3): void {
    const oldOrigin = eyeOrigin();
    effects?.splat(oldOrigin, UP, cfg.splatColors, 32);
    zombie.position.copy(dest);
    zombie.prevPosition.copy(dest);
    zombie.velocity.set(0, 0, 0);
    zombie.updateHitboxes();
    orbitAngle = Math.atan2(dest.z - FOUNTAIN.z, dest.x - FOUNTAIN.x);
    orbitDir = -orbitDir;

    effects?.splat(eyeOrigin(), UP, cfg.splatColors, 48);
    // Clamp the expanding jumpable Signal Nova onto the playable floor level beneath arrival
    const waveY = (dest.y > 0.5 && dest.y < 3.5) ? 0 : dest.y;
    const waveOrigin = new THREE.Vector3(dest.x, waveY, dest.z);
    triggerNovaRing(waveOrigin, blinkCfg.color, blinkCfg.novaRadius, {
      damaging: true,
      speed: novaSpeed,
      startRadius: novaStartRadius,
    });
    sound?.play?.('voidRiftBurst');
  }

  function updateRelays(dt: number): void {
    const speedMult = backlashTimer > 0 ? 0.25 : phase >= 3 ? 1.45 : phase === 2 ? 1.15 : 0.85;
    relayClock += dt * relayCfg.orbitSpeed * speedMult;

    for (const r of relays) {
      if (r.state === 'shattered') {
        r.respawnTimer -= dt;
        if (r.respawnTimer <= 0) {
          r.state = 'idle';
          r.maxHp = Math.max(1, zombie.maxHealth * relayCfg.healthFraction);
          r.hp = r.maxHp;
        }
      }
      r.angle = r.baseAngle + relayClock;
      r.localPos.set(
        Math.cos(r.angle) * relayCfg.orbitRadius,
        Math.sin(relayClock * 2.1 + r.index * 2.094) * relayCfg.verticalSpread,
        Math.sin(r.angle) * relayCfg.orbitRadius,
      );
    }

    if (relayOverloadTimer > 0 && !activeBeam) {
      relayOverloadTimer -= dt;
      if (relayOverloadTimer <= 0) {
        deactivateActiveRelays();
      }
    }

    if (phase >= relayCfg.minPhase && backlashTimer <= 0 && relayOverloadTimer <= 0 && !activeBeam) {
      relayOverloadCooldown -= dt * cooldownRate();
    }

    syncExtraHitboxes();
  }

  function updateRifts(dt: number): void {
    for (let i = rifts.length - 1; i >= 0; i--) {
      const r = rifts[i];
      r.age += dt;
      if (!r.erupted) {
        const progress = Math.min(1, r.age / r.chargeSeconds);
        const s = 0.15 + 0.85 * progress;
        r.coreMesh.scale.set(s, 1, s);
        r.coreMesh.rotation.y += dt * (1.2 + progress * 2.6);
        r.coreMat.opacity = (riftSigilTex ? 0.42 : 0.22) + 0.55 * progress;
        r.ringMat.opacity = 0.65 + 0.35 * Math.sin(r.age * 24);
        if (r.age >= r.chargeSeconds) {
          r.erupted = true;
          r.pillarMesh.visible = true;
          r.pillarMat.opacity = 0.88;
          effects?.splat(r.pos.clone().setY(r.pos.y + 0.6), UP, [riftCfg.color, riftCfg.coreColor, 0xffffff], 28);
          sound?.play?.('voidRiftBurst');
        }
      } else {
        const eruptAge = r.age - r.chargeSeconds;
        const fade = Math.max(0, 1 - eruptAge / r.eruptSeconds);
        r.pillarMat.opacity = 0.88 * fade;
        r.ringMat.opacity = 0.7 * fade;
        r.coreMat.opacity = 0.45 * fade;
        if (!r.hitPlayer && eruptAge <= r.eruptSeconds * 0.65) {
          const dist = Math.hypot(player.position.x - r.pos.x, player.position.z - r.pos.z);
          if (dist <= riftCfg.radius && Math.abs(player.position.y - r.pos.y) <= 2.6) {
            r.hitPlayer = true;
            events.emit('playerHit', { damage: riftCfg.damage, zombie, source: 'clearanceRift', ...hitMeta(r.pos) });
            if (player.velocity) player.velocity.y = Math.max(player.velocity.y, riftCfg.liftSpeed);
          }
        }
        if (eruptAge >= r.eruptSeconds) {
          r.ringMesh.removeFromParent(); r.ringMat.dispose();
          r.coreMesh.removeFromParent(); r.coreMat.dispose();
          r.pillarMesh.removeFromParent(); r.pillarMat.dispose();
          rifts.splice(i, 1);
        }
      }
    }
  }

  function updateBolts(dt: number): void {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      b.age += dt;
      const next = b.pos.clone().addScaledVector(b.vel, dt);
      const blocked = lineBlocked(b.pos, next, colliders);
      b.pos.copy(next);
      b.mesh.position.copy(b.pos);
      b.mesh.rotation.x += dt * 9;
      b.mesh.rotation.y += dt * 11;

      const playerCenter = tmpVec.set(player.position.x, player.position.y + 1.05, player.position.z);
      const hit = b.pos.distanceTo(playerCenter) <= boltCfg.hitRadius;
      if (hit) {
        events.emit('playerHit', { damage: boltCfg.damage, zombie, source: 'deadChannelBolt', ...hitMeta(b.pos) });
        effects?.splat(b.pos, UP, [boltCfg.color, boltCfg.coreColor], 18);
      }
      if (hit || blocked || b.age >= boltCfg.maxSeconds) {
        if (blocked && !hit) effects?.splat(b.pos, UP, [boltCfg.color, 0xffffff], 10);
        b.mesh.removeFromParent();
        b.mat.dispose();
        bolts.splice(i, 1);
      }
    }
  }

  function updateBeam(dt: number): void {
    if (!activeBeam) return;
    const origin = eyeOrigin();
    const tx = player.position.x - origin.x;
    const ty = player.position.y + 1.05 - origin.y;
    const tz = player.position.z - origin.z;
    const targetYaw = Math.atan2(tx, tz);
    const targetPitch = Math.atan2(ty, Math.max(0.01, Math.hypot(tx, tz)));
    const diffYaw = Math.atan2(Math.sin(targetYaw - activeBeam.yaw), Math.cos(targetYaw - activeBeam.yaw));
    const maxStep = (activeBeam.phase === 'telegraph' ? 2.4 : beamCfg.sweepRate * (phase >= 3 ? 1.2 : 1)) * dt;
    activeBeam.yaw += Math.max(-maxStep, Math.min(maxStep, diffYaw));
    activeBeam.pitch += (targetPitch - activeBeam.pitch) * Math.min(1, dt * 3.5);

    const cosP = Math.cos(activeBeam.pitch);
    const dir = new THREE.Vector3(Math.sin(activeBeam.yaw) * cosP, Math.sin(activeBeam.pitch), Math.cos(activeBeam.yaw) * cosP).normalize();
    const length = raycastDistance(origin, dir, beamCfg.range, colliders);
    const hitPointX = origin.x + dir.x * length;
    const hitPointY = origin.y + dir.y * length;
    const hitPointZ = origin.z + dir.z * length;

    // Broadcast Beam Halo at eye aperture
    beamHaloMesh.visible = true;
    beamHaloMesh.position.copy(origin).addScaledVector(dir, 0.35);
    beamHaloMesh.lookAt(hitPointX, hitPointY, hitPointZ);
    beamHaloSpin += dt * (activeBeam.phase === 'sweep' ? 5.5 : 3.0);
    beamHaloMesh.rotateZ(beamHaloSpin);

    activeBeam.timer -= dt;
    if (activeBeam.phase === 'telegraph') {
      const progress = Math.max(0, Math.min(1, 1 - activeBeam.timer / Math.max(0.05, activeBeam.duration)));
      // Dual-rail converging lock-on telegraph (left & right rails pinch inward onto target sightline)
      const railSpread = (1 - progress) * 0.65 + 0.04;
      tmpRight.crossVectors(UP, dir);
      if (tmpRight.lengthSq() < 1e-4) tmpRight.set(1, 0, 0);
      else tmpRight.normalize();

      railLeftMesh.visible = true;
      railRightMesh.visible = true;
      beamMesh.visible = false;
      beamCoreMesh.visible = false;
      beamImpactMesh.visible = false;

      railLeftMesh.position.copy(origin).addScaledVector(tmpRight, -railSpread);
      railLeftMesh.lookAt(hitPointX - tmpRight.x * (railSpread * 0.25), hitPointY, hitPointZ - tmpRight.z * (railSpread * 0.25));
      railLeftMesh.scale.set(1 + progress * 0.5, 1 + progress * 0.5, length);

      railRightMesh.position.copy(origin).addScaledVector(tmpRight, railSpread);
      railRightMesh.lookAt(hitPointX + tmpRight.x * (railSpread * 0.25), hitPointY, hitPointZ + tmpRight.z * (railSpread * 0.25));
      railRightMesh.scale.set(1 + progress * 0.5, 1 + progress * 0.5, length);

      railMat.color.setHex(progress > 0.72 ? beamCfg.color : beamCfg.telegraphColor);
      railMat.opacity = 0.45 + 0.45 * progress + 0.12 * Math.sin(activeBeam.timer * 32);

      const haloScale = 0.55 + progress * 0.85;
      beamHaloMesh.scale.set(haloScale, haloScale, 1);
      beamHaloMat.opacity = 0.45 + 0.5 * progress;

      if (activeBeam.timer <= 0) {
        activeBeam.phase = 'sweep';
        activeBeam.timer = beamCfg.sweepSeconds;
        activeBeam.duration = beamCfg.sweepSeconds;
        activeBeam.tickTimer = 0;
        railLeftMesh.visible = false;
        railRightMesh.visible = false;
        sound?.play?.('voidBeam');
      }
      return;
    }

    // Active sweeping Broadcast Beam (blocked cleanly by Atrium pillars & fountain)
    railLeftMesh.visible = false;
    railRightMesh.visible = false;
    beamMesh.visible = true;
    beamMesh.position.copy(origin);
    beamMesh.lookAt(hitPointX, hitPointY, hitPointZ);
    beamMesh.scale.set(1.28, 1.28, length);
    beamMat.color.setHex(beamCfg.color);
    beamMat.opacity = 0.86;

    beamCoreMesh.visible = true;
    beamCoreMesh.position.copy(origin);
    beamCoreMesh.lookAt(hitPointX, hitPointY, hitPointZ);
    beamCoreMesh.scale.set(0.42, 0.42, length);
    beamCoreMat.opacity = 0.92;

    beamHaloMesh.scale.set(1.45, 1.45, 1);
    beamHaloMat.opacity = 0.92;

    // Pillar/fountain cover impact flare & sparks
    const hitCover = length < beamCfg.range - 0.15;
    beamImpactMesh.visible = hitCover;
    if (hitCover) {
      beamImpactMesh.position.set(hitPointX - dir.x * 0.08, hitPointY - dir.y * 0.08, hitPointZ - dir.z * 0.08);
      beamImpactMesh.lookAt(origin);
      beamImpactMesh.scale.setScalar(0.85 + 0.2 * Math.sin(activeBeam.timer * 30));
      impactFlareMat.opacity = 0.88;
      beamSparkTimer -= dt;
      if (beamSparkTimer <= 0) {
        beamSparkTimer = 0.14;
        effects?.splat(beamImpactMesh.position.clone(), UP, [beamCfg.color, 0x3ef2ff, 0xffffff], 8);
      }
    }

    activeBeam.tickTimer -= dt;
    if (activeBeam.tickTimer <= 0) {
      // Closest point on beam segment [origin, origin + dir * length] to player's chest
      const px = player.position.x - origin.x;
      const py = player.position.y + 1.05 - origin.y;
      const pz = player.position.z - origin.z;
      const proj = Math.max(0, Math.min(length, px * dir.x + py * dir.y + pz * dir.z));
      const cx = px - dir.x * proj;
      const cy = py - dir.y * proj;
      const cz = pz - dir.z * proj;
      if (Math.hypot(cx, cy, cz) <= beamCfg.hitRadius) {
        activeBeam.tickTimer = beamCfg.tickSeconds;
        events.emit('playerHit', { damage: beamCfg.damage, zombie, source: 'broadcastBeam', ...hitMeta(origin) });
        effects?.splat(new THREE.Vector3(player.position.x, player.position.y + 1.1, player.position.z), UP, [beamCfg.color, 0xffffff], 14);
      }
    }
    if (activeBeam.timer <= 0) {
      activeBeam = null;
      hideBeamVisuals();
      syncBossBarState();
    }
  }

  function updateNovas(dt: number): void {
    for (let i = novas.length - 1; i >= 0; i--) {
      const n = novas[i];
      n.age += dt;
      const t = n.age / n.duration;
      if (t >= 1) {
        n.mesh.removeFromParent();
        n.mat.dispose();
        if (n.crestMesh && n.crestMat) {
          n.crestMesh.removeFromParent();
          n.crestMat.dispose();
        }
        novas.splice(i, 1);
        continue;
      }

      n.radius = n.startRadius + t * (n.maxRadius - n.startRadius);
      n.mesh.scale.set(n.radius, 1, n.radius);
      n.mat.opacity = 0.9 * (1 - t * 0.75);
      if (n.crestMesh && n.crestMat) {
        n.crestMesh.scale.set(n.radius, Math.max(0.25, 1 - t * 0.5), n.radius);
        n.crestMat.opacity = 0.58 * (1 - t * 0.8);
      }

      // Jumpable Signal Nova: hits grounded players when the expanding wave band sweeps across them;
      // jumping over the ring (dy >= jumpClearanceY) clears it cleanly with zero damage!
      if (n.damaging && !n.hitPlayer && zombie.isAlive) {
        const dx = player.position.x - n.origin.x;
        const dz = player.position.z - n.origin.z;
        const flatDist = Math.hypot(dx, dz);
        const dy = player.position.y - n.origin.y;
        const inWaveBand = Math.abs(flatDist - n.radius) <= n.ringWidth
          || (n.age <= dt * 2.5 && flatDist <= n.radius + n.ringWidth * 0.5);
        const grounded = dy >= -0.5 && dy < n.jumpClearanceY;
        if (inWaveBand && grounded) {
          n.hitPlayer = true;
          const inv = flatDist > 1e-4 ? 1 / flatDist : 1;
          events.emit('playerHit', {
            damage: blinkCfg.novaDamage,
            zombie,
            source: 'signalNova',
            knockback: { x: dx * inv * blinkCfg.novaPushSpeed, z: dz * inv * blinkCfg.novaPushSpeed },
            ...hitMeta(n.origin),
          });
        }
      }
    }
  }

  // Custom hovering movement: glides smoothly around the Atrium court, hovering cleanly above obstacles.
  zombie.control = (dt, ctx) => {
    if (zombie.introTimer > 0 || zombie.phaseShiftTimer > 0) return false;
    if (!ctx.canAttack) {
      zombie.velocity.set(0, 0, 0);
      return true;
    }
    // During Dead-Air Backlash, hold steady and drop elevation toward player eye-level.
    if (backlashTimer > 0) {
      zombie.velocity.set(0, 0, 0);
      const targetY = zombie.position.y > 0.5 ? 0.4 : 0;
      zombie.position.y += (targetY - zombie.position.y) * Math.min(1, dt * 5);
      return true;
    }
    zombie.faceToward(ctx.player.position, dt);
    // Hold steady while charging/firing the sweeping beam or preparing a spatial blink.
    if (activeBeam || activeBlink) {
      zombie.velocity.set(0, 0, 0);
      return true;
    }

    const inAtrium = map?.arena === bossRush.stage.id;
    const speed = hoverCfg.chaseSpeed * (phase >= 3 ? (cfg.enrage?.speedMultiplier ?? 1.22) : 1) * zombie.slowFraction;

    if (inAtrium) {
      // Smoothly glide along an Atrium court orbit outside the fountain (unless perched over the fountain/balcony).
      const onUpper = zombie.position.y > 4.0;
      const onFountain = Math.hypot(zombie.position.x - FOUNTAIN.x, zombie.position.z - FOUNTAIN.z) < 2.5 && zombie.position.y >= 1.5;
      if (onUpper || onFountain) {
        zombie.velocity.set(0, 0, 0);
        return true;
      }
      orbitAngle += orbitDir * hoverCfg.orbitSpeed * dt * (phase >= 3 ? 1.3 : 1);
      const targetRadius = 6.2;
      const tx = Math.max(ATRIUM_BOUNDS.minX, Math.min(ATRIUM_BOUNDS.maxX, FOUNTAIN.x + Math.cos(orbitAngle) * targetRadius));
      const tz = Math.max(ATRIUM_BOUNDS.minZ, Math.min(ATRIUM_BOUNDS.maxZ, FOUNTAIN.z + Math.sin(orbitAngle) * targetRadius));
      const dx = tx - zombie.position.x;
      const dz = tz - zombie.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        const step = Math.min(dist, speed * dt);
        zombie.position.x += (dx / dist) * step;
        zombie.position.z += (dz / dist) * step;
        zombie.velocity.set((dx / dist) * (step / dt), 0, (dz / dist) * (step / dt));
      } else {
        zombie.velocity.set(0, 0, 0);
      }
      // Keep clear of the central fountain tiers while orbiting on floor level.
      const fx = zombie.position.x - FOUNTAIN.x;
      const fz = zombie.position.z - FOUNTAIN.z;
      const fDist = Math.hypot(fx, fz);
      if (fDist > 1e-4 && fDist < FOUNTAIN.clearRadius) {
        zombie.position.x = FOUNTAIN.x + (fx / fDist) * FOUNTAIN.clearRadius;
        zombie.position.z = FOUNTAIN.z + (fz / fDist) * FOUNTAIN.clearRadius;
      }
      zombie.position.y += (0 - zombie.position.y) * Math.min(1, dt * 3);
      return true;
    }

    // Standard mall fallback (e.g., debug summon or future secret normal-mode ending): hover at preferred range toward player.
    const dx = ctx.player.position.x - zombie.position.x;
    const dz = ctx.player.position.z - zombie.position.z;
    const dist = Math.hypot(dx, dz);
    let move = 0;
    if (dist > hoverCfg.maxRange) move = 1;
    else if (dist < hoverCfg.minRange) move = -0.65;
    if (Math.abs(move) > 0 && dist > 1e-4) {
      const vx = (dx / dist) * speed * move;
      const vz = (dz / dist) * speed * move;
      zombie.position.x += vx * dt;
      zombie.position.z += vz * dt;
      zombie.velocity.set(vx, 0, vz);
    } else {
      zombie.velocity.set(0, 0, 0);
    }
    zombie.position.y += (ctx.player.position.y - zombie.position.y) * Math.min(1, dt * 2.5);
    return true;
  };

  function cleanupFx(): void {
    for (const r of rifts) {
      r.ringMesh.removeFromParent(); r.ringMat.dispose();
      r.coreMesh.removeFromParent(); r.coreMat.dispose();
      r.pillarMesh.removeFromParent(); r.pillarMat.dispose();
    }
    rifts.length = 0;
    for (const b of bolts) { b.mesh.removeFromParent(); b.mat.dispose(); }
    bolts.length = 0;
    for (const n of novas) {
      n.mesh.removeFromParent(); n.mat.dispose();
      if (n.crestMesh && n.crestMat) { n.crestMesh.removeFromParent(); n.crestMat.dispose(); }
    }
    novas.length = 0;
    if (activeBlink) {
      activeBlink.markerMesh.removeFromParent();
      activeBlink.markerMat.dispose();
      activeBlink = null;
    }
    for (const r of relays) {
      r.tetherMesh.visible = false;
      setExtraHitboxActive(r.hitbox, false);
    }
    activeBeam = null;
    hideBeamVisuals();
  }

  syncExtraHitboxes();
  syncBossBarState();

  return {
    get phase() { return phase; },
    get rifts() { return rifts; },
    get bolts() { return bolts; },
    get novas() { return novas; },
    get relays() { return relays; },
    get beamActive() { return Boolean(activeBeam); },
    get backlashActive() { return backlashTimer > 0; },
    surfaceSpeed: 1,
    update(dt: number): void {
      updateRifts(dt);
      updateBolts(dt);
      updateNovas(dt);

      if (!zombie.isAlive || zombie.state === 'spawning') {
        if (!zombie.isAlive) {
          zombie.anchorBacklash = false;
          backlashTimer = 0;
          if (activeBeam) { activeBeam = null; hideBeamVisuals(); }
          deactivateActiveRelays();
        }
        return;
      }

      updateRelays(dt);

      // 3-Phase Escalation checks (66% -> Phase 2, 33% -> Phase 3)
      const hpFrac = zombie.health / zombie.maxHealth;
      if (phase < 2 && hpFrac <= cfg.thresholds.phase2) {
        enterPhase(2, 'phase2');
        return;
      }
      if (phase < 3 && hpFrac <= cfg.thresholds.phase3) {
        enterPhase(3, 'enrage');
        return;
      }

      // Dead-Air Backlash exposed stagger window
      if (backlashTimer > 0) {
        backlashTimer = Math.max(0, backlashTimer - dt);
        zombie.anchorBacklash = backlashTimer > 0;
        zombie.eldritchCast = false;
        syncBossBarState();
        return;
      }
      zombie.anchorBacklash = false;

      // Active Spatial Blink windup
      if (activeBlink) {
        zombie.eldritchCast = true;
        activeBlink.timer -= dt;
        activeBlink.markerMesh.rotation.y += dt * 7;
        activeBlink.markerMat.opacity = 0.35 + 0.45 * Math.sin(activeBlink.timer * 22);
        if (activeBlink.timer <= 0) {
          const dest = activeBlink.dest;
          activeBlink.markerMesh.removeFromParent();
          activeBlink.markerMat.dispose();
          activeBlink = null;
          zombie.eldritchCast = false;
          executeBlink(dest);
          syncBossBarState();
        }
        return;
      }

      // Active Broadcast Beam
      if (activeBeam) {
        zombie.eldritchCast = true;
        updateBeam(dt);
        if (!activeBeam) zombie.eldritchCast = false;
        syncBossBarState();
        return;
      }

      // Active Dead-Channel Bolt windup
      if (boltWindup > 0) {
        zombie.eldritchCast = true;
        boltWindup -= dt;
        if (boltWindup <= 0) {
          zombie.eldritchCast = false;
          fireDeadChannelBolts();
        }
        syncBossBarState();
        return;
      }

      zombie.eldritchCast = false;
      const rate = cooldownRate();
      riftCooldown -= dt * rate;
      boltCooldown -= dt * rate;
      if (phase >= beamCfg.minPhase) beamCooldown -= dt * rate;
      if (phase >= blinkCfg.minPhase) blinkCooldown -= dt * rate;

      // Priority order: Spatial Blink -> Broadcast Beam -> Clearance Rifts -> Dead-Channel Bolts
      if (phase >= blinkCfg.minPhase && blinkCooldown <= 0) {
        blinkCooldown = blinkCfg.cooldownSeconds;
        startSpatialBlink();
      } else if (phase >= beamCfg.minPhase && beamCooldown <= 0) {
        beamCooldown = beamCfg.cooldownSeconds;
        startBroadcastBeam();
      } else if (riftCooldown <= 0) {
        riftCooldown = riftCfg.cooldownSeconds;
        castClearanceRifts();
      } else if (boltCooldown <= 0) {
        boltCooldown = boltCfg.cooldownSeconds;
        boltWindup = boltCfg.windupSeconds;
      }

      syncBossBarState();
    },
    dispose(): void {
      disposed = true;
      zombie.control = null;
      zombie.controlled = false;
      zombie.eldritchCast = false;
      zombie.anchorBacklash = false;
      zombie.anchorRelays = null;
      zombie.onBeforeHit = null;
      zombie.updateExtraHitboxes = null;
      zombie.bossBarState = null;
      cleanupFx();
      fxRoot.removeFromParent();
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTexs) t.dispose();
    },
  };
}
