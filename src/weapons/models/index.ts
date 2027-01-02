// =============================================================================
// WEAPON MODEL REGISTRY
// First-person models by name (weapons.<id>.viewmodel.model in config/weapons.ts).
// A new gun = a new file here that exports a model builder and a display builder,
// plus one line below.
//
// A model builder takes the weapon's config entry and optional skin id and returns:
//   root              THREE.Object3D: the gun + hands, pointing down -Z, origin = where it's held
//   muzzle            Object3D on the gun where tracers and the muzzle flash start
//   animate(state)    gun-specific animation every frame (trigger, hands during reload...);
//                     state = { sinceFire, reloadProgress, reloadWeight, chargeProgress, time, loaded } (time: a running clock, for a skin's treatment;
//                     loaded: the magazine holds a round, false once the last is fired)
//   leftHandVisible   setter: hide the support hand (the box cutter arm replaces it)
//   mounts            where upgrade parts go: barrel / top / side / grip / magazine / sticker (upgradeParts.js); optional build: the Build-A-Blaster
//                     patch's own spot when the sticker's can't be seen in your hands (models/buildVisual.js)
// Optional, for a model of more than one gun (the akimbo BOGO, models/bogo.js):
//   onFire(flash)            a shot: the model picks the gun it comes from (muzzle may be a getter) and moves the flash there
//   createUpgradeVisuals()   its own attachment parts (instead of one upgradeParts.js set on root)
//   skinTargets              [{ root, mounts }]: where a skin's pattern and badge print (instead of root + mounts)
// animate's state also carries aimAmount (0 hip .. 1 right mouse held).
// A display builder returns just the gun (no hands), for the wall-buy display.
// =============================================================================

import * as THREE from 'three';
import { buildStapleGunModel, buildStapleGunDisplay } from './stapleGun.ts';
import { buildPriceGunModel, buildPriceGunDisplay } from './priceGun.ts';
import { buildNailGunModel, buildNailGunDisplay } from './nailGun.ts';
import { buildRivetRifleModel, buildRivetRifleDisplay } from './rivetRifle.ts';
import { buildCoilNailerModel, buildCoilNailerDisplay } from './coilNailer.js';
import { buildBarcodeScannerModel, buildBarcodeScannerDisplay } from './barcodeScanner.js';

import { buildFoamDartBlasterModel, buildFoamDartBlasterDisplay } from './foamDartBlaster.js';
import { buildConfettiCannonModel, buildConfettiCannonDisplay } from './confettiCannon.js';
import { buildLeafBlowerModel, buildLeafBlowerDisplay } from './leafBlower.js';
import { buildTennisBallLauncherModel, buildTennisBallLauncherDisplay } from './tennisBallLauncher.ts';
import { buildReturnToSenderModel, buildReturnToSenderDisplay } from './returnToSender.ts';
import { buildStargazerModel, buildStargazerDisplay } from './stargazer.ts';
import { buildBottleRocketModel, buildBottleRocketDisplay } from './bottleRocket.js';
import { buildBalloonLauncherModel, buildBalloonLauncherDisplay } from './balloonLauncher.js';
import { buildBogoModel, buildBogoDisplay } from './bogo.js';
import { resolveGunColors } from '../skinPalette.ts';
import type { SkinColorWeaponDef } from '../skinPalette.ts';
import { applySkinPattern } from './skinPattern.ts';
import { applySkinTreatment } from './skinTreatments.ts';
import { applySkinBadge } from './skinBadge.ts';
import { gunSkin } from '../../config/skins.ts';
import type { UpgradeVisuals, WeaponMounts } from './upgradeParts.ts';

export type { WeaponMountSpec, WeaponMounts, UpgradeVisuals, UpgradeVisualState } from './upgradeParts.ts';
export type { GunColors, SkinColorWeaponDef } from '../skinPalette.ts';

export interface WeaponModelAnimationState {
  sinceFire: number;
  reloadProgress: number;
  reloadWeight: number;
  chargeProgress: number;
  time: number;
  loaded: boolean;
  aimAmount: number;
  inspectTime?: number;
  inspectWeight?: number;
}

export interface WeaponSkinTarget {
  root: THREE.Object3D;
  mounts?: WeaponMounts;
}

export interface WeaponModel {
  root: THREE.Object3D;
  muzzle: THREE.Object3D;
  mounts?: WeaponMounts;
  animate(state: WeaponModelAnimationState): void;
  leftHandVisible: boolean;
  onFire?: (flash: THREE.Object3D, side?: 'left' | 'right' | null) => void;
  createUpgradeVisuals?: () => UpgradeVisuals;
  skinTargets?: WeaponSkinTarget[];
}

export interface WeaponModelBuilder {
  model: (def: SkinColorWeaponDef, skinId?: string | null) => WeaponModel;
  display: (def: SkinColorWeaponDef) => THREE.Group;
}

const builders: Record<string, WeaponModelBuilder> = {
  rivetRifle: { model: buildRivetRifleModel, display: buildRivetRifleDisplay },
  coilNailer: { model: buildCoilNailerModel, display: buildCoilNailerDisplay },
  barcodeScanner: { model: buildBarcodeScannerModel, display: buildBarcodeScannerDisplay },
  foamDartBlaster: { model: buildFoamDartBlasterModel, display: buildFoamDartBlasterDisplay },
  confettiCannon: { model: buildConfettiCannonModel, display: buildConfettiCannonDisplay },
  leafBlower: { model: buildLeafBlowerModel, display: buildLeafBlowerDisplay },
  tennisBallLauncher: { model: buildTennisBallLauncherModel, display: buildTennisBallLauncherDisplay },
  returnToSender: { model: buildReturnToSenderModel, display: buildReturnToSenderDisplay },
  stargazer: { model: buildStargazerModel, display: buildStargazerDisplay },
  bottleRocket: { model: buildBottleRocketModel, display: buildBottleRocketDisplay },
  balloonLauncher: { model: buildBalloonLauncherModel, display: buildBalloonLauncherDisplay },
  bogo: { model: buildBogoModel, display: buildBogoDisplay },
  stapleGun: { model: buildStapleGunModel, display: buildStapleGunDisplay },
  priceGun: { model: buildPriceGunModel, display: buildPriceGunDisplay },
  nailGun: { model: buildNailGunModel, display: buildNailGunDisplay },
};

function builderFor(def: SkinColorWeaponDef): WeaponModelBuilder {
  const name = typeof def.viewmodel?.model === 'string' ? def.viewmodel.model : '';
  const b = builders[name];
  if (!b) throw new Error(`Unknown weapon model "${String(def.viewmodel?.model)}" (weapons.${def.id}.viewmodel.model)`);
  return b;
}

// A slot 2 skin's printed pattern, a slot 3 skin's treatment and the Employee of the Month badge go on after the build (models/skinPattern.js,
// models/skinTreatments.js, models/skinBadge.js); other skins and the default are untouched. A treatment runs from the model's own animate().
export function buildWeaponModel(def: SkinColorWeaponDef, skinId?: string | null): WeaponModel {
  const model = builderFor(def).model(def, skinId);
  const targets: WeaponSkinTarget[] = model.skinTargets ?? [{ root: model.root, mounts: model.mounts }];
  for (const t of targets) applySkinPattern(t.root, def, skinId, t.mounts);
  const treatment = applySkinTreatment(model.root, def, skinId);
  applySkinBadge(targets[0].root, def, skinId, targets[0].mounts); // (one badge: a pair wears it on the right gun)
  if (treatment) {
    const animate = model.animate;
    model.animate = (state) => { animate?.call(model, state); treatment.animate(state?.time ?? 0); };
  }
  return model;
}

export function buildWeaponDisplay(def: SkinColorWeaponDef, skinId?: string | null): THREE.Group {
  // Display builders already resolve their defaults. Supply a copy of the chosen
  // colour set only for the locker and YOUR conveyor gun; world displays omit it.
  const painted: SkinColorWeaponDef = skinId ? { ...def, viewmodel: { ...def.viewmodel, ...resolveGunColors(def, skinId) } } : def;
  const display = builderFor(def).display(painted);
  const skinTargets = display.userData.skinTargets as WeaponSkinTarget[] | undefined;
  const targets: WeaponSkinTarget[] = skinTargets ?? [{ root: display, mounts: mountsOf(def) }]; // (a pair: each gun)
  const skin = skinId ? gunSkin(def.id, skinId) : undefined;
  if (skin?.pattern) for (const t of targets) applySkinPattern(t.root, def, skinId, t.mounts);
  applySkinTreatment(display, def, skinId); // (display.userData.skinTreatment: the locker preview animates it; elsewhere it holds still)
  if (skin?.badge) applySkinBadge(targets[0].root, def, skinId, targets[0].mounts);
  return display;
}

// A display has no mounts of its own; a printed one borrows the model's (where its keep-outs go). One default model per gun, built once.
const mountCache = new Map<string, WeaponMounts>();
function mountsOf(def: SkinColorWeaponDef): WeaponMounts {
  if (!mountCache.has(def.id)) mountCache.set(def.id, builderFor(def).model(def).mounts ?? {});
  return mountCache.get(def.id)!;
}
