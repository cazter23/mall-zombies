// =============================================================================
// VIEWMODEL
// The first-person gun you see in the lower-right of the screen. It lives in
// its own little scene that is drawn AFTER the world with the depth buffer
// cleared, so the gun never pokes through walls. A "rig" copies the camera's
// position and rotation every frame; the gun hangs off the rig. The gun has its
// own camera with a fixed FOV, so ADS zoom narrows the world view but doesn't
// blow the gun up. While aiming it slides to the center, sight on the crosshair.
//
// This file is the part every gun shares; the gun + hands model and its own
// animation (trigger, hands while reloading) come from weapons/models/. Every
// gun's model is built up front, but only the one in your hands is IN the scene
// (the rest wait detached: a hidden model would still be walked every frame).
// Layers, all added together on the "holder" each frame:
//   rest pose    hip offset sliding to the ADS offset
//   reload pose  keyframes from weapons.<id>.viewmodel.reload.gunKeys (eases out if cancelled)
//   recoil       springs kicked on every shot (and by reload jolts): snap back, settle forward
//   sway         lags behind when you turn, catches up when you stop
//   walk bob     gentle side-to-side "smile" with your steps; breathing when idle
//   landing      a quick dip when you land from a jump
//   sprint pose  lowered and turned across the body (feel.sprintFx)
//   switching    the gun drops out of view and the next one comes up (feel.weaponSwitch)
//   melee        the gun drops aside while a box cutter arm slashes across
// Everything that wiggles is scaled way down while aiming, so it never fights your aim.
// All of it is visual only: shots come from the camera, not the gun model.
// =============================================================================

import * as THREE from 'three';
import { feel } from '../config/feel.ts';
import { gunSkin } from '../config/skins.ts';
import { makeBoxMesh, buildDeformedBoxGeometry } from '../player/body.ts';
import { wardrobeLook, wardrobeItems } from '../config/wardrobe.ts';
import { createSleeveStyler } from '../player/wardrobeAppearance.ts';
import { buildCuffedArmSegment } from './models/arms.ts';
import { createSpring, createSpring3 } from '../core/spring.ts';
import { samplePose } from '../core/keyframes.ts';
import type { PoseKey, Vec3Like } from '../core/keyframes.ts';
import { buildWeaponModel } from './models/index.ts';
import type { WeaponModel } from './models/index.ts';
import { createMuzzleFlash } from './muzzleFlash.ts';
import type { MuzzleFlash, MuzzleFlashConfig } from './muzzleFlash.ts';
import { buildOf, workshopStuffings } from '../config/workshop.ts';
import { kiosk } from '../config/kiosk.ts';
import { createUpgradeVisuals } from './models/upgradeParts.ts';
import type { UpgradeVisuals } from './models/upgradeParts.ts';
import { tierOf, attachmentsOf, renewalsOf } from './upgrades.ts';
import type { UpgradeMod } from './upgrades.ts';
import { applyMetalSheen } from '../fx/metalSheen.ts';
import type { MetalSheenConfig } from '../fx/metalSheen.ts';
import type { SleeveStyler } from '../player/wardrobeAppearance.ts';
import type { WeaponRecoilModel } from './gunStats.ts';

export interface ViewmodelPoseKey {
  t: number;
  pos?: readonly number[];
  rot?: readonly number[];
}

export interface ViewmodelMeleeColors {
  handle: number;
  blade: number;
  grip: number;
}

export interface ViewmodelMeleeDef {
  colors: ViewmodelMeleeColors;
  impactProgress: number;
}

export interface ViewmodelReloadSpec {
  gunKeys?: readonly ViewmodelPoseKey[];
  cameraDipDegrees?: number;
  [key: string]: unknown;
}

export interface ViewmodelGunViewmodel {
  model?: string;
  hipOffset?: { x: number; y: number; z: number };
  hipPitchDegrees?: number;
  aimYawDegrees?: number;
  hipRollDegrees?: number;
  reload: ViewmodelReloadSpec;
  [key: string]: unknown;
}

export interface ViewmodelWeaponDef {
  id: string;
  muzzleFlash?: MuzzleFlashConfig | Record<string, unknown>;
  recoil: { model: WeaponRecoilModel };
  ads: { offset: { x: number; y: number; z: number } };
  viewmodel: ViewmodelGunViewmodel;
  modList?: readonly UpgradeMod[];
  loaner?: boolean;
}

export interface ViewmodelWeaponInitDef extends ViewmodelWeaponDef {
  muzzleFlash: MuzzleFlashConfig;
}

function sampleViewmodelPose(keys: readonly ViewmodelPoseKey[], t: number, outPos: Vec3Like, outRot: Vec3Like): void {
  samplePose(keys as readonly PoseKey[], t, outPos, outRot);
}

export interface ViewmodelWeaponState {
  def: { id: string };
  reloadProgress: number | null;
  chargeProgress?: number;
  magazine: number;
}

export interface ViewmodelPlayerState {
  yaw: number;
  pitch: number;
  velocity: { x: number; y: number; z: number };
  grounded: boolean;
  stance: string;
  stats: { walkSpeed: number };
  sprintAmount: number;
  bobPhase: number;
  vault: { progress: number | null };
}

export interface ViewmodelUpdateState {
  weapon: ViewmodelWeaponState;
  shownDef?: ViewmodelWeaponDef;
  switchLower?: number;
  aimAmount: number;
  meleeProgress?: number | null;
  meleeReverse?: boolean;
  meleeContact?: boolean;
  throwBusy?: boolean;
  player: ViewmodelPlayerState;
  inspectProgress?: number | null;
}

export interface ViewmodelLightingGrade {
  exposure?: number;
  tint?: readonly [number, number, number];
}

export interface ViewmodelOptions {
  skinFor?: (gunId: string) => string | null | undefined;
}

export interface ViewmodelWarmupExtras {
  roots: THREE.Group[];
  dispose(): void;
}

export interface ViewmodelJolt {
  back?: number;
  up?: number;
  pitchDegrees?: number;
  rollDegrees?: number;
}

export interface Viewmodel {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  worldLight: THREE.PointLight;
  setSleeves: SleeveStyler;
  setMeleeWear(item: string | null): void;
  fire(aimAmount?: number, def?: ViewmodelWeaponDef, side?: 'left' | 'right' | null): void;
  dryFire(def?: ViewmodelWeaponDef): void;
  jolt(jolt: ViewmodelJolt): void;
  update(frameTime: number, worldCamera: THREE.PerspectiveCamera, state: ViewmodelUpdateState): void;
  getMuzzleWorldPosition(out: THREE.Vector3): THREE.Vector3;
  setMeleeColors(colors: Pick<ViewmodelMeleeColors, 'handle' | 'blade'>): void;
  warmupExtras(): ViewmodelWarmupExtras;
  setEnvironment(nextEnv: THREE.Texture, cfg: MetalSheenConfig): void;
  setLighting(grade: ViewmodelLightingGrade | null | undefined): void;
  reset(): void;
}

interface GunEntry {
  def: ViewmodelWeaponDef;
  model: WeaponModel;
  flash: MuzzleFlash;
  upgrades: UpgradeVisuals;
}

const stuffingsTable: Record<string, { color: number } | undefined> = workshopStuffings;

const DEG_TO_RAD = Math.PI / 180;
const clamp = (v: number, max: number): number => Math.max(-max, Math.min(max, v));

const meleeFistGeo = buildDeformedBoxGeometry(2, 2, 2, (x, y, z) => {
  let nx = x;
  let ny = y;
  if (Math.abs(x) > 0.25 && Math.abs(y) > 0.25) {
    nx *= 0.86;
    ny *= 0.88;
  }
  return [nx, ny, z];
});

const meleeBladeGeo = buildDeformedBoxGeometry(1, 1, 2, (x, y, z) => {
  // Trapezoid snap-off utility blade: angled cutting tip at -Z
  let ny = y;
  if (z < -0.1 && y > 0) {
    const t = (-0.1 - z) / 0.4;
    ny = y * (1 - 0.82 * t) - 0.35 * t;
  }
  return [x, ny, z];
});

/** Left forearm + faceted hand holding a yellow snap-off box cutter, pointing -Z. Hidden until a melee swing. */
function buildMeleeArm(meleeColors: ViewmodelMeleeColors) {
  const c = feel.body.colors;
  const arm = new THREE.Group();
  const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  const fist = new THREE.Group();
  const wrist = new THREE.Group();
  arm.add(wrist);
  wrist.add(fist);
  const add = <T extends THREE.Object3D>(mesh: T): T => (fist.add(mesh), mesh);

  // Faceted fist + curled fingers + thumb bracing the cutter spine
  const skinMat = new THREE.MeshStandardMaterial({ color: c.skin, roughness: 0.76, flatShading: true });
  const shadeMat = new THREE.MeshStandardMaterial({ color: c.skinShade ?? c.skin, roughness: 0.78, flatShading: true });
  const hand = add(new THREE.Mesh(meleeFistGeo, skinMat));
  hand.scale.set(0.058, 0.058, 0.078);
  const knuckles = add(new THREE.Mesh(meleeFistGeo, shadeMat));
  knuckles.scale.set(0.024, 0.054, 0.068);
  knuckles.position.set(0.026, -0.002, -0.006);
  const thumb = add(new THREE.Mesh(meleeFistGeo, skinMat));
  thumb.scale.set(0.02, 0.022, 0.052);
  thumb.position.set(0.008, 0.028, -0.015);
  thumb.rotation.x = 0.45;

  // Tapered forearm + cuffed red polo sleeve running back and down-left out of the screen.
  buildCuffedArmSegment(arm, V(0, -0.01, 0.03), V(-0.07, -0.24, 0.22), V(-0.1, -0.36, 0.3), 0.056, 0.052);

  // Box cutter angled up and forward out of the fist: faceted yellow handle, dark guide channel & slider, trapezoid blade.
  const cutter = new THREE.Group();
  cutter.rotation.x = 1.0;
  fist.add(cutter);
  const part = (
    color: number,
    sx: number,
    sy: number,
    sz: number,
    x: number,
    y: number,
    z: number,
    geo: THREE.BufferGeometry | null = null,
    metalness = 0.15,
    roughness = 0.55,
  ): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> => {
    const mesh = geo
      ? new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true }))
      : makeBoxMesh(color);
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x, y, z);
    cutter.add(mesh);
    return mesh;
  };
  const handleMesh = part(meleeColors.handle, 0.034, 0.032, 0.132, 0, 0.012, -0.07, meleeFistGeo, 0.1, 0.42);
  part(meleeColors.grip, 0.036, 0.01, 0.095, 0, -0.002, -0.068, null, 0.1, 0.8); // lower rubber grip insert
  part(meleeColors.grip, 0.014, 0.01, 0.035, 0, 0.031, -0.05, null, 0.2, 0.7); // thumb slider
  const bladeMesh = part(meleeColors.blade, 0.005, 0.03, 0.062, 0, 0.008, -0.165, meleeBladeGeo, 0.78, 0.25);
  bladeMesh.name = 'cutterBlade';
  // The Customer Service tiers recolour the handle and blade (config/upgrades.ts melee colors; createGame calls setMeleeColors).
  const setColors = ({ handle, blade }: Pick<ViewmodelMeleeColors, 'handle' | 'blade'>): void => {
    handleMesh.material.color.setHex(handle);
    bladeMesh.material.color.setHex(blade);
  };
  arm.userData.setColors = setColors;

  const outline = new THREE.Shape([
    [-.076, -.08], [-.083, .033], [-.055, .09], [-.022, .073], [-.022, .192],
    [-.012, .213], [.017, .216], [.034, .197], [.033, .066], [.064, .063],
    [.083, .027], [.076, -.083],
  ].map(([x, y]) => new THREE.Vector2(x, y)));
  const foam = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outline, { depth: .048, bevelEnabled: true, bevelSegments: 1, bevelThickness: .008, bevelSize: .008 }),
    new THREE.MeshStandardMaterial({ color: wardrobeItems.foamFinger.color, roughness: 1, flatShading: true }),
  );
  foam.name = 'wardrobeFoamFinger';
  foam.position.set(0, -.045, -.022);
  for (const [x, y, w, h, roll] of [[.005, .127, .018, .1, 0], [-.02, .165, .03, .014, .6], [0, -.026, .091, .013, 0]]) {
    const stripe = makeBoxMesh(0xe7edff);
    stripe.scale.set(w, h, .005);
    stripe.position.set(x, y, .058);
    stripe.rotation.z = roll;
    foam.add(stripe);
  }
  wrist.add(foam);
  foam.visible = false;
  arm.visible = false;
  return { arm, wrist, setFoam(worn: boolean) { foam.visible = worn; fist.visible = !worn; }, setColors };
}

/**
 * @param weaponDefs every gun the player can hold (config/weapons.ts entries); a model is built for each
 * @param meleeDef   the box cutter
 * @param options.skinFor the base coat a gun wears (checked when it becomes active). A skinned model is built the first
 *                        time its gun is held in that skin, not at start-up: only the default looks are built up front.
 */
export function createViewmodel(
  weaponDefs: readonly ViewmodelWeaponInitDef[],
  meleeDef: ViewmodelMeleeDef,
  { skinFor = () => undefined }: ViewmodelOptions = {},
): Viewmodel {
  const scene = new THREE.Scene();
  const baseHemiSky = new THREE.Color(0xfff6e6);
  const baseHemiGround = new THREE.Color(0x4a3f55);
  const baseHemiIntensity = 1.6;
  const vmHemi = new THREE.HemisphereLight(baseHemiSky, baseHemiGround, baseHemiIntensity);
  scene.add(vmHemi);

  const rig = new THREE.Group(); // follows the camera
  scene.add(rig);

  const baseKeyColor = new THREE.Color(0xffffff);
  const baseKeyIntensity = 1.4;
  const keyLight = new THREE.DirectionalLight(baseKeyColor, baseKeyIntensity); // fixed relative to the view
  keyLight.position.set(1, 2, 1);
  rig.add(keyLight);
  rig.add(keyLight.target);
  const tintColor = new THREE.Color();
  let envMap: THREE.Texture | null = null;
  let envCfg: MetalSheenConfig | null = null;

  const holder = new THREE.Group(); // rest pose + every animation layer, recomputed each frame
  rig.add(holder);

  // The muzzle-flash lights are shared by all guns (lights must never come and go: see muzzleFlash.js).
  const handLight = new THREE.PointLight(0xffffff, 0, 1, 1);
  const worldLight = new THREE.PointLight(0xffffff, 0, 1, 2);

  // One model + flash per gun in its default look, built now; a skinned one is added by variantFor() when first held.
  // Only the gun in hand hangs on the holder (setActive swaps them): 15 hidden models were 3,800 objects whose matrices
  // the renderer and getMuzzleWorldPosition still walked every frame.
  const guns = new Map<string, GunEntry>();
  const variantKey = (gunId: string, skinId?: string | null): string => skinId ? `${gunId}:${skinId}` : gunId;
  function addGun(def: ViewmodelWeaponInitDef, skinId?: string | null): GunEntry {
    const model = buildWeaponModel(def, skinId);
    const flash = createMuzzleFlash(def.muzzleFlash, { handLight, worldLight });
    model.muzzle.add(flash.object);
    const upgrades = model.createUpgradeVisuals?.() ?? createUpgradeVisuals(model); // attachment parts + tier sticker, all hidden for now (a pair of guns fits its own)
    if (envMap && envCfg) applyMetalSheen(model.root, envMap, envCfg);
    const entry: GunEntry = { def, model, flash, upgrades };
    guns.set(variantKey(def.id, skinId), entry);
    return entry;
  }
  for (const def of weaponDefs) addGun(def);
  let active = guns.get(weaponDefs[0].id)!;
  holder.add(active.model.root);
  rig.add(handLight); // permanently on rig (always visible) so hiding a gun hand never drops it from the scene's light list

  const { arm: meleeArm, wrist, setFoam, setColors: setMeleeArmColors } = buildMeleeArm(meleeDef.colors);
  rig.add(meleeArm);
  // The sleeve styler scans the rig (the gun in hand, the box cutter arm); every model waiting off the rig is handed to it too.
  const setSleeves = createSleeveStyler(rig);
  for (const entry of guns.values()) if (entry !== active) setSleeves.add(entry.model.root);
  let wearingFoam = false;

  const vm = feel.viewmodel;
  const camera = new THREE.PerspectiveCamera(vm.fov, 1, 0.01, 10);

  // Recoil (and reload jolts): one spring for position, one for rotation (tuned per gun).
  const kickPos = createSpring3(active.def.recoil.model);
  const kickRot = createSpring3(active.def.recoil.model);
  // Landing dip: a softer spring.
  const landY = createSpring(vm.landing);
  const landPitch = createSpring(vm.landing);

  let time = 0; // for breathing
  let sinceFire = Infinity; // seconds since the last trigger squeeze (drives the model's trigger)
  let reloadWeight = 0; // 1 while reloading; eases to 0 if a reload is cancelled
  let throwWeight = 0; // 1 while throwing equipment; eases in/out smoothly
  let reloadShown = 0; // reload progress being shown (kept after a cancel so it can ease out)
  let prevYaw: number | null = null;
  let prevPitch: number | null = null;
  let yawRate = 0; // smoothed turn speeds (radians/second) for sway
  let pitchRate = 0;
  let walkBlend = 0;
  let wasGrounded = true;
  let fallSpeed = 0; // fastest downward speed during the current fall
  let inspectTime = 0;
  let inspectWeight = 0;
  const inspectPos = new THREE.Vector3();
  const inspectRot = new THREE.Vector3();
  const reloadPos = { x: 0, y: 0, z: 0 };
  const reloadRot = { x: 0, y: 0, z: 0 };

  // Random left-or-right, 50..100% strength: every shot twists a little differently.
  const randomSide = () => (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5);

  // The model for this gun in the skin it wears: the default one, or its skinned twin (built once, on first use, and
  // given the sleeves being worn: the styler only knew the models that existed when it was made).
  function variantFor(def: ViewmodelWeaponDef): GunEntry | undefined {
    const skinId = skinFor(def.id);
    if (!skinId || !gunSkin(def.id, skinId)) return guns.get(def.id);
    const key = variantKey(def.id, skinId);
    if (!guns.has(key)) {
      const base = guns.get(def.id);
      if (base) setSleeves.add(addGun(base.def as ViewmodelWeaponInitDef, skinId).model.root);
    }
    return guns.get(key);
  }

  // Reuse the model, but keep its stats current when upgrades re-resolve the same gun.
  function setActive(def: ViewmodelWeaponDef): void {
    const next = variantFor(def);
    if (!next || (next === active && active.def === def)) return;
    if (next !== active) {
      holder.remove(active.model.root); // (off the scene, not just hidden: nothing walks a gun that isn't in hand)
      active.flash.reset();
      handLight.intensity = 0;
      worldLight.intensity = 0;
      active = next;
      holder.add(active.model.root);
      sinceFire = Infinity;
      reloadWeight = 0;
      inspectWeight = 0;
    }
    active.def = def;
    kickPos.setParams(active.def.recoil.model);
    kickRot.setParams(active.def.recoil.model);
  }

  return {
    scene,
    camera, // render the viewmodel scene with this, not the world camera
    worldLight, // add to the world scene: the muzzle flash lights up the room
    setSleeves,
    setMeleeWear(item) {
      wearingFoam = item === 'foamFinger';
      setFoam(wearingFoam);
    },

    // A shot just fired. `aimAmount` 0..1 (ADS kicks the model much less).
    fire(aimAmount = 0, def: ViewmodelWeaponDef = active.def, side: 'left' | 'right' | null = null) {
      // A purchase and shot can happen in one fixed tick, before update() sees the new definition.
      setActive(def);
      const rk = active.def.recoil.model;
      const m = 1 + (rk.adsMultiplier - 1) * aimAmount;
      kickPos.kick(0, rk.up * m, rk.back * m);
      kickRot.kick(
        rk.pitchDegrees * DEG_TO_RAD * m,
        rk.yawDegrees * DEG_TO_RAD * m * randomSide(),
        rk.rollDegrees * DEG_TO_RAD * m * randomSide(),
      );
      active.model.onFire?.(active.flash.object, side); // (a pair of guns: that one, 'left' / 'right', fires, and the flash moves onto it)
      const stuffing = buildOf(def.modList ?? [])?.stuffing;
      active.flash.trigger(aimAmount, stuffing ? (stuffingsTable[stuffing]?.color ?? null) : null); // (a built gun's flash is its stuffing's colour)
      sinceFire = 0;
      // A shot ends any reload pose at once (a shell-by-shell gun fired mid-reload: barrels snap shut
      // for the shot instead of easing closed over reloadBlendOutSeconds with the flash showing open).
      reloadWeight = 0;
      inspectWeight = 0;
    },

    // Trigger squeezed on an empty gun: the trigger moves, the gun barely does, no flash.
    dryFire(def: ViewmodelWeaponDef = active.def) {
      setActive(def);
      kickRot.kick(active.def.recoil.model.pitchDegrees * DEG_TO_RAD * vm.dryFireKick, 0, 0);
      sinceFire = 0;
    },

    // A bump from an animation event (e.g. slapping in a new magazine). Meters / degrees.
    jolt({ back = 0, up = 0, pitchDegrees = 0, rollDegrees = 0 }: ViewmodelJolt) {
      kickPos.kick(0, up, back);
      kickRot.kick(pitchDegrees * DEG_TO_RAD, 0, rollDegrees * DEG_TO_RAD);
    },

    /**
     * Call every rendered frame, after the world camera has been placed.
     * `weapon` is the gun in hand (its reload drives the reload pose); `shownDef` which model to show
     * (mid-switch it's still the old gun while it drops away); `switchLower` 0 (up) .. 1 (out of view).
     * `aimAmount` 0 (hip) .. 1 (fully aimed). `meleeProgress` 0..1 through a box cutter
     * swing, or null. `player` gives look angles, movement and footstep phase.
     */
    update(
      frameTime: number,
      worldCamera: THREE.PerspectiveCamera,
      { weapon, shownDef = weapon.def as ViewmodelWeaponDef, switchLower = 0, aimAmount, meleeProgress = null, meleeReverse = false, meleeContact = false, throwBusy = false, player, inspectProgress = null }: ViewmodelUpdateState,
    ) {
      const dt = frameTime;
      setActive(shownDef);
      const { model, flash } = active;
      // Show this gun's upgrades (shownDef is the resolved gun: its mods say which tier and attachments).
      const mods = shownDef.modList ?? [];
      active.upgrades.show({ tier: tierOf(mods), renewals: renewalsOf(mods), attachments: attachmentsOf(mods),
        build: buildOf(mods), loaner: !!shownDef.loaner, time });
      const look = active.def.viewmodel;
      const ads = active.def.ads.offset;
      rig.position.copy(worldCamera.position);
      rig.quaternion.copy(worldCamera.quaternion);
      camera.position.copy(worldCamera.position);
      camera.quaternion.copy(worldCamera.quaternion);
      if (camera.aspect !== worldCamera.aspect) {
        camera.aspect = worldCamera.aspect;
        camera.updateProjectionMatrix();
      }
      const adsScale = (multiplier: number): number => 1 + (multiplier - 1) * aimAmount;

      time += dt;
      sinceFire += dt;
      kickPos.update(dt);
      kickRot.update(dt);
      landY.update(dt);
      landPitch.update(dt);
      flash.update(dt);

      // --- Reload pose (this gun's keyframes; a cancelled reload eases back instead of snapping) ---
      const progress = weapon.def.id === active.def.id ? weapon.reloadProgress : null; // (ids: guns are resolved copies)
      if (progress !== null) {
        reloadShown = progress;
        reloadWeight = 1;
      } else if (dt > 0) {
        reloadWeight = Math.max(0, reloadWeight - dt / vm.reloadBlendOutSeconds);
      }
      if (look.reload.gunKeys) sampleViewmodelPose(look.reload.gunKeys, reloadShown, reloadPos, reloadRot);
      const rw = reloadWeight;
      // Small nod on heavier reloads, confined to the hands camera so aim stays fixed.
      if (rw && look.reload.cameraDipDegrees) {
        const dip = Math.sin(Math.PI * reloadShown);
        camera.rotateX(-look.reload.cameraDipDegrees * DEG_TO_RAD * rw * dip * dip);
      }

      // --- Sway: lag behind the turn ---
      const sw = vm.sway;
      if (dt > 0) {
        const rawYaw = prevYaw === null ? 0 : (player.yaw - prevYaw) / dt;
        const rawPitch = prevPitch === null ? 0 : (player.pitch - prevPitch) / dt;
        const k = Math.min(1, sw.smoothing * dt);
        yawRate += (clamp(rawYaw, sw.maxTurnSpeed) - yawRate) * k;
        pitchRate += (clamp(rawPitch, sw.maxTurnSpeed) - pitchRate) * k;
      }
      prevYaw = player.yaw;
      prevPitch = player.pitch;
      const swayK = adsScale(sw.adsMultiplier);
      // Turning right (yaw falling) swings the gun left and rolls it into the turn; looking up dips it.
      const swayX = clamp(yawRate * sw.metersPerTurnSpeed, sw.maxMeters) * swayK;
      const swayY = clamp(-pitchRate * sw.metersPerTurnSpeed, sw.maxMeters) * swayK;
      const swayYaw = clamp(-yawRate * sw.degreesPerTurnSpeed, sw.maxDegrees) * DEG_TO_RAD * swayK;
      const swayPitch = clamp(-pitchRate * sw.degreesPerTurnSpeed, sw.maxDegrees) * DEG_TO_RAD * swayK;
      const swayRoll = clamp(yawRate * sw.rollDegreesPerTurnSpeed, sw.maxDegrees) * DEG_TO_RAD * swayK;

      // --- Walk bob ("smile" path with your steps) and breathing ---
      const wb = vm.walkBob;
      const speed = Math.hypot(player.velocity.x, player.velocity.z);
      const onFeet = player.grounded && player.stance !== 'slide';
      const walkTarget = onFeet ? Math.min(1, speed / player.stats.walkSpeed) : 0;
      walkBlend += (walkTarget - walkBlend) * Math.min(1, wb.blendSpeed * dt);
      const bob = walkBlend * (1 - player.sprintAmount) * adsScale(wb.adsMultiplier); // sprint has its own pose
      const step = Math.sin(player.bobPhase);
      const bobX = step * wb.side * bob;
      const bobY = (Math.abs(step) - 1) * wb.up * bob;
      const bobRoll = step * wb.rollDegrees * DEG_TO_RAD * bob;
      const br = vm.breathing;
      const breath = adsScale(br.adsMultiplier) * (1 - walkBlend * 0.6);
      const breathY = Math.sin(time * br.speed) * br.up * breath;
      const breathPitch = Math.sin(time * br.speed - 0.6) * br.pitchDegrees * DEG_TO_RAD * breath;

      // --- Landing dip, stronger after a longer fall ---
      const ld = vm.landing;
      if (!player.grounded) {
        fallSpeed = Math.max(fallSpeed, -player.velocity.y);
      } else {
        if (!wasGrounded && fallSpeed > ld.minFallSpeed) {
          const s = adsScale(ld.adsMultiplier);
          landY.kick(-Math.min(ld.maxDip, fallSpeed * ld.dipPerSpeed) * s);
          landPitch.kick(-Math.min(ld.maxPitchDegrees, fallSpeed * ld.pitchPerSpeed) * DEG_TO_RAD * s);
        }
        fallSpeed = 0;
      }
      wasGrounded = player.grounded;

      // --- Add the layers up ---
      const lerp = (a: number, b: number): number => a + (b - a) * aimAmount;
      const hip = look.hipOffset ?? { x: 0, y: 0, z: 0 };
      holder.position.set(
        lerp(hip.x, ads.x) + reloadPos.x * rw + kickPos.x + swayX + bobX,
        lerp(hip.y, ads.y) + reloadPos.y * rw + kickPos.y + landY.value + swayY + bobY + breathY,
        lerp(hip.z, ads.z) + reloadPos.z * rw + kickPos.z,
      );
      holder.rotation.set(
        lerp(look.hipPitchDegrees ?? 0, 0) * DEG_TO_RAD + reloadRot.x * rw + kickRot.x + landPitch.value + swayPitch + breathPitch,
        lerp(look.aimYawDegrees ?? 0, 0) * DEG_TO_RAD + reloadRot.y * rw + kickRot.y + swayYaw,
        lerp(look.hipRollDegrees ?? 0, 0) * DEG_TO_RAD + reloadRot.z * rw + kickRot.z + swayRoll + bobRoll,
      );

      // Sprinting: lower the gun and turn it across the body, swinging with each step.
      const s = player.sprintAmount * (1 - aimAmount);
      if (s > 0.001) {
        const fx = feel.sprintFx;
        holder.position.x += s * (fx.gunRight + step * fx.gunBobSide);
        holder.position.y -= s * (fx.gunDrop + Math.abs(Math.cos(player.bobPhase)) * fx.gunBobUp);
        holder.position.z += s * fx.gunBack;
        holder.rotation.x -= s * fx.gunPitchDegrees * DEG_TO_RAD;
        holder.rotation.y += s * fx.gunYawDegrees * DEG_TO_RAD;
        holder.rotation.z += s * fx.gunRollDegrees * DEG_TO_RAD;
      }

      // Switching: drop out of view (and come back up).
      if (switchLower > 0) {
        const ws = feel.weaponSwitch;
        const e = switchLower * switchLower * (3 - 2 * switchLower);
        holder.position.y -= e * ws.dropMeters;
        holder.rotation.x -= e * ws.tiltDegrees * DEG_TO_RAD;
        // Draw along a shallow arc, unwinding the wrist before the gun settles.
        const arc = 4 * e * (1 - e);
        holder.position.z += arc * 0.032;
        if (look.model !== 'bogo') {
          holder.position.x += e * 0.055;
          holder.rotation.z -= arc * 13 * DEG_TO_RAD;
          holder.rotation.y += e * 12 * DEG_TO_RAD;
        }
      }

      // Vaulting: tuck the gun away while the standing body rises over the obstacle.
      const vaultProgress = player.vault.progress;
      if (vaultProgress !== null) {
        // Pull in before the feet pass, then extend as the body comes down.
        const stepAt = THREE.MathUtils.smoothstep;
        const tuck = stepAt(vaultProgress, 0, 0.31) * (1 - stepAt(vaultProgress, 0.61, 1));
        const turn = stepAt(vaultProgress, 0.06, 0.43) * (1 - stepAt(vaultProgress, 0.55, 0.95));
        holder.position.z += tuck * 0.023;
        if (look.model !== 'bogo') {
          holder.position.x -= feel.body.vaultSide * turn * 0.072;
          holder.rotation.y += turn * 23 * DEG_TO_RAD;
          holder.rotation.z += feel.body.vaultSide * turn * 12 * DEG_TO_RAD;
        }
        holder.position.y -= tuck * feel.vault.gunDrop;
        holder.rotation.x -= tuck * feel.vault.gunTiltDegrees * DEG_TO_RAD;
      }

      // Thrown equipment (Kiosk Kevin): dip the gun out of the way while throwing.
      const throwTarget = throwBusy ? 1 : 0;
      throwWeight += (throwTarget - throwWeight) * Math.min(1, dt * kiosk.throw.gunBlendSpeed);
      if (throwWeight > 0.001) {
        const e = throwWeight * throwWeight * (3 - 2 * throwWeight);
        holder.position.y -= e * kiosk.throw.gunDrop;
        holder.rotation.x -= e * kiosk.throw.gunTiltDegrees * DEG_TO_RAD;
      }

      // Keep the last pose for a short release when an action interrupts inspection.
      if (inspectProgress !== null && meleeProgress === null && vaultProgress === null && !throwBusy) {
        inspectTime = inspectProgress;
        inspectWeight = 1;
      } else {
        inspectWeight = Math.max(0, inspectWeight - dt / 0.09);
      }
      const inspectBlend = inspectWeight * (1 - aimAmount);
      if (inspectBlend && look.model !== 'bogo') {
        sampleViewmodelPose(vm.inspectKeys, inspectTime, inspectPos, inspectRot);
        holder.position.addScaledVector(inspectPos, inspectBlend);
        holder.rotation.x += inspectRot.x * inspectBlend;
        holder.rotation.y += inspectRot.y * inspectBlend;
        holder.rotation.z += inspectRot.z * inspectBlend;
      }

      // The gun's own moving parts (trigger, hands during the reload, charge state).
      const chargeProgress = weapon.def.id === active.def.id ? (weapon.chargeProgress ?? 0) : 0;
      const loaded = weapon.def.id === active.def.id ? weapon.magazine > 0 : true; // (the Bottle Rocket Bazooka shows its rocket's nose only when loaded)
      model.animate({ sinceFire, reloadProgress: reloadShown, reloadWeight: rw, chargeProgress, time, loaded, aimAmount,
        inspectTime, inspectWeight: inspectBlend });

      // Melee: drop the gun aside, swap the left hand for the box cutter arm and slash.
      const mel = vm.melee;
      meleeArm.visible = meleeProgress !== null;
      model.leftHandVisible = meleeProgress === null;
      if (meleeProgress !== null) {
        const p = meleeProgress;
        const out = Math.sin(Math.PI * Math.min(1, p / .32) / 2)
          * Math.cos(Math.PI * Math.max(0, p - .48) / 1.04);
        holder.position.x += out * .085;
        holder.position.y -= out * mel.gunDrop;
        holder.rotation.z -= out * mel.gunTiltDegrees * DEG_TO_RAD;

        // Spend the first ~25 ms of a connected recovery resisting contact.
        // Catch up by the end, without slowing misses or changing the attack timer.
        const recovery = Math.max(0, (p - meleeDef.impactProgress) / (1 - meleeDef.impactProgress));
        const drag = meleeContact ? .07 * (1 - Math.exp(-9 * recovery)) * (1 - recovery) ** 2 : 0;
        const phase = p - drag;
        sampleViewmodelPose(meleeReverse ? mel.back : mel.across, phase, meleeArm.position, meleeArm.rotation);
        if (wearingFoam) meleeArm.position.y -= wardrobeLook.foamDrop;
        const turn = Math.tanh((phase - meleeDef.impactProgress) * 10) * (meleeReverse ? -1 : 1);
        wrist.rotation.set(-.14 - .14 * turn, -.23 * turn, -.26 * turn);
      }

      // The world and hand flash lights sit at the muzzle/flash (only matter while lit).
      if (worldLight.intensity > 0) this.getMuzzleWorldPosition(worldLight.position);
      if (handLight.intensity > 0) {
        rig.updateMatrixWorld(true);
        active.flash.object.getWorldPosition(handLight.position);
        rig.worldToLocal(handLight.position);
      }
    },

    // World-space position of the gun's muzzle (where tracers start).
    getMuzzleWorldPosition(out: THREE.Vector3) {
      rig.updateMatrixWorld(true);
      return active.model.muzzle.getWorldPosition(out);
    },

    // New run: everything settled.
    /** Recolour the box cutter: { handle, blade } (a Customer Service tier). reset() puts the plain colours back. */
    setMeleeColors(colors: Pick<ViewmodelMeleeColors, 'handle' | 'blade'>) {
      setMeleeArmColors(colors);
    },

    /** Temporarily attach unequipped gun models (hidden) to viewmodel.scene so shader warm-up compiles every gun upfront. */
    warmupExtras() {
      const warmupGroup = new THREE.Group();
      warmupGroup.name = 'viewmodel_warmup';
      warmupGroup.visible = false;
      const borrowed: THREE.Object3D[] = [];
      for (const entry of guns.values()) {
        if (entry === active || entry.model.root.parent) continue;
        borrowed.push(entry.model.root);
        warmupGroup.add(entry.model.root);
      }
      return {
        roots: [warmupGroup],
        dispose() {
          for (const root of borrowed) {
            if (root.parent === warmupGroup) warmupGroup.remove(root);
          }
          warmupGroup.removeFromParent();
        },
      };
    },

    /** Apply the shared metal-sheen environment map to every built gun, future skinned variants, and the melee arm. */
    setEnvironment(nextEnv: THREE.Texture, cfg: MetalSheenConfig) {
      envMap = nextEnv;
      envCfg = cfg;
      for (const entry of guns.values()) applyMetalSheen(entry.model.root, envMap, envCfg);
      applyMetalSheen(meleeArm, envMap, envCfg);
    },

    /** Couple the viewmodel lights to the active room grade & horror state while staying readable in dark corridors. */
    setLighting(grade: ViewmodelLightingGrade | null | undefined) {
      if (!grade) return;
      const scale = Math.max(0.64, Math.min(1.15, grade.exposure ?? 1));
      vmHemi.intensity = baseHemiIntensity * scale;
      keyLight.intensity = baseKeyIntensity * scale;
      if (grade.tint) {
        tintColor.setRGB(
          1 + (grade.tint[0] - 1) * 0.45,
          1 + (grade.tint[1] - 1) * 0.45,
          1 + (grade.tint[2] - 1) * 0.45,
        );
        vmHemi.color.copy(baseHemiSky).multiply(tintColor);
        keyLight.color.copy(baseKeyColor).multiply(tintColor);
      } else {
        vmHemi.color.copy(baseHemiSky);
        keyLight.color.copy(baseKeyColor);
      }
    },

    reset() {
      setMeleeArmColors(meleeDef.colors);
      kickPos.reset();
      kickRot.reset();
      landY.reset();
      landPitch.reset();
      for (const g of guns.values()) g.flash.reset();
      handLight.intensity = 0;
      worldLight.intensity = 0;
      sinceFire = Infinity;
      reloadWeight = 0;
      reloadShown = 0;
      inspectTime = 0;
      inspectWeight = 0;
      throwWeight = 0;
      walkBlend = 0;
      wasGrounded = true;
      fallSpeed = 0;
      prevYaw = null;
      prevPitch = null;
      yawRate = 0;
      pitchRate = 0;
    },
  };
}
