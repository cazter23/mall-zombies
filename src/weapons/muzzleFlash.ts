// =============================================================================
// MUZZLE FLASH
// A short, bright stylized 3D burst at the gun's muzzle:
//   - Two crossed axial planes along -Z (outer flame jet + additive hot core)
//     anchored at the barrel mouth for real 3D depth in hip-fire.
//   - Front-facing starburst + hot radial core sprites cycling across 4 random
//     burst/jet texture variants so rapid fire never repeats the same shape.
//   - Two shared lights (gun/hands + world) with a snappy non-linear decay.
// Config: weapons.<id>.muzzleFlash.
//
// The lights always exist (at zero brightness when idle): adding/removing lights
// at runtime makes three.js recompile shaders, which would hitch on the first shot.
// =============================================================================

import * as THREE from 'three';
import { makeFlashTexture, makeFlashJetTexture, makeFlashCoreTexture } from '../world/textures.ts';

const BURST_SPECS = [
  { rays: 6, seed: 3 },
  { rays: 7, seed: 11 },
  { rays: 8, seed: 23 },
  { rays: 5, seed: 37 },
];
const JET_SEEDS = [5, 17, 29, 43];

export interface MuzzleFlashConfig {
  forwardOffset: number;
  outerColor: number;
  coreColor: number;
  lightColor: number;
  handLightRange: number;
  worldLightRange: number;
  handLightIntensity: number;
  worldLightIntensity: number;
  seconds: number;
  size: number;
  coreSize: number;
  sizeJitter: number;
  adsWidth: number;
  adsHeight: number;
  adsTwistFraction: number;
  outerOpacity: number;
}

export interface MuzzleFlashLights {
  handLight: THREE.PointLight;
  worldLight: THREE.PointLight;
}

export interface MuzzleFlash {
  object: THREE.Group;
  worldLight: THREE.PointLight;
  trigger(aimAmount?: number, tint?: number | null): void;
  update(dt: number): void;
  reset(): void;
}

interface FlashTextures {
  bursts: THREE.CanvasTexture[];
  jets: THREE.CanvasTexture[];
  core: THREE.CanvasTexture;
}

let sharedTextures: FlashTextures | null = null;
let sharedJetGeo: THREE.PlaneGeometry | null = null;

function getFlashTextures(): FlashTextures {
  if (!sharedTextures) {
    sharedTextures = {
      bursts: BURST_SPECS.map((spec) => makeFlashTexture(spec)),
      jets: JET_SEEDS.map((seed) => makeFlashJetTexture({ seed })),
      core: makeFlashCoreTexture(),
    };
  }
  return sharedTextures;
}

// Unit plane in the YZ plane stretching from z = 0 (u = 0, barrel mouth) to z = -1 (u = 1, forward).
function getJetGeometry(): THREE.PlaneGeometry {
  if (!sharedJetGeo) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0.5, 0, 0);
    geo.rotateY(Math.PI / 2);
    sharedJetGeo = geo;
  }
  return sharedJetGeo;
}

// `lights` (optional): { handLight, worldLight } shared by every gun's flash, so switching guns
// never changes how many lights exist (see the note above). The flash recolors them when it fires.
export function createMuzzleFlash(cfg: MuzzleFlashConfig, lights: MuzzleFlashLights | null = null): MuzzleFlash {
  const textures = getFlashTextures();
  const jetGeo = getJetGeometry();

  // The outer burst is drawn normally so its color holds up against bright walls; the core glows
  // (additive) on top of it.
  const sprite = (map: THREE.Texture, color: number, blending: THREE.Blending, renderOrder: number): THREE.Sprite => {
    const material = new THREE.SpriteMaterial({
      map,
      color,
      blending,
      transparent: true,
      depthWrite: false, // depth-TESTED, so the hands and gun hide the parts of the burst behind them
    });
    const s = new THREE.Sprite(material);
    s.renderOrder = renderOrder;
    return s;
  };

  // Attach `object` to the gun's muzzle point. It stays visible; only the burst inside toggles
  // (a light inside a hidden group drops out of the scene's light list, causing a recompile).
  const object = new THREE.Group();
  object.position.z = -cfg.forwardOffset; // keeps handLight and front sprites clear of the barrel nose
  const burst = new THREE.Group();
  const outer = sprite(textures.bursts[0], cfg.outerColor, THREE.NormalBlending, 10);
  const core = sprite(textures.core, cfg.coreColor, THREE.AdditiveBlending, 12);

  // Two crossed axial planes starting right at the barrel mouth and shooting forward along -Z.
  const jetGroup = new THREE.Group();
  jetGroup.position.z = cfg.forwardOffset * 0.72;
  const outerJetMat = new THREE.MeshBasicMaterial({
    map: textures.jets[0],
    color: cfg.outerColor,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const coreJetMat = new THREE.MeshBasicMaterial({
    map: textures.jets[0],
    color: cfg.coreColor,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  for (const roll of [0, Math.PI / 2]) {
    const outerFin = new THREE.Mesh(jetGeo, outerJetMat);
    outerFin.rotation.z = roll;
    outerFin.renderOrder = 10;
    jetGroup.add(outerFin);

    const coreFin = new THREE.Mesh(jetGeo, coreJetMat);
    coreFin.rotation.z = roll;
    coreFin.scale.set(0.55, 0.55, 0.62);
    coreFin.renderOrder = 11;
    jetGroup.add(coreFin);
  }

  burst.add(jetGroup, outer, core);
  burst.visible = false;
  object.add(burst);

  // Lights the gun and hands (lives in the viewmodel scene, on the muzzle).
  const handLight = lights ? lights.handLight : new THREE.PointLight(cfg.lightColor, 0, cfg.handLightRange, 1);
  if (!lights) object.add(handLight);
  // Lights the world around the player (add to the world scene; placed every frame).
  const worldLight = lights ? lights.worldLight : new THREE.PointLight(cfg.lightColor, 0, cfg.worldLightRange, 2);

  const duration = cfg.seconds * 1.25;
  let life = 0; // seconds left
  let scaleX = 1;
  let scaleY = 1;
  let scaleZ = 1;
  let lastBurstIdx = -1;
  let lastJetIdx = -1;

  const pickIndex = (count: number, prev: number): number => {
    const idx = Math.floor(Math.random() * (count - 1));
    return idx >= prev && prev >= 0 ? idx + 1 : idx;
  };

  return {
    object,
    worldLight,

    // A shot just fired. `aimAmount` 0..1: down the sights the burst is wide and flat, so it
    // blasts out both sides of the gun's nose and stays below the crosshair.
    trigger(aimAmount = 0, tint: number | null = null) {
      life = duration;
      const outerHex = tint ?? cfg.outerColor; // (a Build-A-Blaster gun's flash takes its stuffing's colour)
      outer.material.color.setHex(outerHex);
      outerJetMat.color.setHex(outerHex);
      handLight.color.setHex(tint ?? cfg.lightColor);
      handLight.distance = Math.max(cfg.handLightRange, 1.25);
      worldLight.color.setHex(tint ?? cfg.lightColor);
      worldLight.distance = cfg.worldLightRange;

      lastBurstIdx = pickIndex(textures.bursts.length, lastBurstIdx);
      lastJetIdx = pickIndex(textures.jets.length, lastJetIdx);
      outer.material.map = textures.bursts[lastBurstIdx];
      outerJetMat.map = textures.jets[lastJetIdx];
      coreJetMat.map = textures.jets[lastJetIdx];

      const jitter = 1 - cfg.sizeJitter + Math.random() * cfg.sizeJitter * 2;
      scaleX = (1 + (cfg.adsWidth - 1) * aimAmount) * jitter;
      scaleY = (1 + (cfg.adsHeight - 1) * aimAmount) * jitter;
      scaleZ = (1 - 0.18 * aimAmount) * (0.9 + Math.random() * 0.25) * jitter;

      // Random twist each shot. (In ADS the flat burst and axial fins stay nearly level below the sight.)
      const twist = Math.PI * (1 - aimAmount * (1 - cfg.adsTwistFraction));
      outer.material.rotation = (Math.random() * 2 - 1) * twist;
      core.material.rotation = (Math.random() * 2 - 1) * Math.PI;
      jetGroup.rotation.z = (Math.random() * 2 - 1) * twist;
    },

    // Call every rendered frame. Frame 1 pops white-hot; core collapses fast while outer plume expands and cools.
    update(dt: number) {
      if (life <= 0) {
        burst.visible = false;
        handLight.intensity = 0;
        worldLight.intensity = 0;
        return;
      }
      const t = Math.max(0, life / duration); // 1 -> 0
      const u = 1 - t; // 0 -> 1
      burst.visible = true;

      const bloom = 0.88 + 0.24 * Math.sqrt(u);
      const jetStretch = 0.82 + 0.36 * Math.sqrt(u);
      const jetPinch = 1.06 - 0.22 * u;
      const coreSnap = 1.18 - 0.55 * u;

      outer.scale.set(cfg.size * scaleX * bloom, cfg.size * scaleY * bloom, 1);
      core.scale.set(cfg.coreSize * 1.25 * scaleX * coreSnap, cfg.coreSize * 1.25 * scaleY * coreSnap, 1);
      jetGroup.scale.set(
        cfg.size * 0.72 * scaleX * jetPinch,
        cfg.size * 0.72 * scaleY * jetPinch,
        cfg.size * 1.45 * scaleZ * jetStretch,
      );

      outer.material.opacity = Math.pow(t, 1.35) * cfg.outerOpacity;
      outerJetMat.opacity = Math.pow(t, 1.25) * cfg.outerOpacity * 0.92;
      core.material.opacity = Math.min(1, t * t * 1.35);
      coreJetMat.opacity = Math.min(1, t * t * 1.15);

      handLight.intensity = cfg.handLightIntensity * 2.2 * Math.pow(t, 1.6);
      worldLight.intensity = cfg.worldLightIntensity * Math.pow(t, 1.5);
      life -= dt;
    },

    reset() {
      life = 0;
      burst.visible = false;
    },
  };
}
