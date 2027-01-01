import * as THREE from 'three';
import { retailUnease as cfg } from '../../config/retailUnease.js';
import { look } from '../../config/look.js';
import { atmosphere } from '../../config/environment.js';
import { feel } from '../../config/feel.ts';
import { drawType } from '../../world/typeKit.js';

interface UneaseScreenMaterial extends THREE.Material {
  map: THREE.Texture | null;
  color: THREE.Color;
}

interface UneaseScreenMesh extends THREE.Object3D {
  material: UneaseScreenMaterial;
}

const isScreenMesh = (object: THREE.Object3D): object is UneaseScreenMesh =>
  'material' in object && Boolean(object.material) && !Array.isArray(object.material);

const isVector3 = (object: THREE.Vector3 | THREE.Object3D): object is THREE.Vector3 =>
  'isVector3' in object && Boolean(object.isVector3);

export interface RetailUneaseMap {
  group?: THREE.Object3D | null;
  zones: Record<string, { open?: boolean } | undefined>;
}

export interface RetailUneasePlayer {
  readonly position: THREE.Vector3;
  readonly yaw: number;
  readonly pitch?: number;
  readonly eyeHeight?: number;
}

export interface RetailUneaseRounds {
  readonly inBreak: boolean;
}

export interface RetailUneaseController {
  update(dt: number): void;
  reset(): void;
}

// Called by the existing horror feature. View changes happen only in quiet intervals;
// the mannequin must have been seen, then remain well outside the player's view.
export function buildRetailUnease({ map, player, rounds }: { map: RetailUneaseMap; player: RetailUneasePlayer; rounds: RetailUneaseRounds }): RetailUneaseController {
  const root = map.group, head = root?.getObjectByName('retail_unease_head');
  const figure = root?.getObjectByName('retail_unease_silhouette');
  if (!root || !head || !figure) return { update() {}, reset() {} };
  const headNode = head, figureNode = figure;
  const position = new THREE.Vector3(), forward = new THREE.Vector3(), offset = new THREE.Vector3();
  // The TV feed art needs a DOM canvas; without one the state/head/figure logic still runs headless-safe.
  let ctx: CanvasRenderingContext2D | null = null, feed: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = cfg.feedWidth; canvas.height = cfg.feedHeight;
    const ctx2d = canvas.getContext('2d');
    if (ctx2d) {
      ctx = ctx2d;
      feed = new THREE.CanvasTexture(canvas);
      feed.colorSpace = THREE.SRGBColorSpace;
    }
  }
  // Keep world positions before batching removes the individual screen meshes.
  const screens = new Set<UneaseScreenMaterial>(), screenPositions: THREE.Vector3[] = [];
  root.traverse(m => {
    if (m.name === 'television_screen' && isScreenMesh(m)) {
      screens.add(m.material);
      screenPositions.push(m.getWorldPosition(new THREE.Vector3()));
    }
  });
  for (const material of screens) {
    if (!feed) continue;
    material.map = feed; material.color.set(0xffffff); material.needsUpdate = true;
  }
  function drawFeed(corridor: boolean): void {
    if (!ctx || !feed) return;
    const w = cfg.feedWidth, h = cfg.feedHeight;
    ctx.fillStyle = '#78b3bd'; ctx.fillRect(0, 0, w, h);
    if (corridor) {
      ctx.fillStyle = '#e3d2b8'; ctx.fillRect(0, 0, w, 88);
      ctx.fillStyle = '#728c88'; ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(106, 70);
      ctx.lineTo(150, 70); ctx.lineTo(w, h); ctx.fill();
      ctx.strokeStyle = '#465456'; ctx.lineWidth = 2;
      for (const x of [18, 58, 198, 238]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(128 + (x - 128) * .17, 70); ctx.stroke(); }
      ctx.fillStyle = '#304c51'; ctx.fillRect(112, 43, 32, 32);
      ctx.fillStyle = '#fff0b7'; ctx.fillRect(105, 10, 46, 5);
      drawType(ctx, 'CAM 01 - CONCOURSE', 8, 117, { role: 'led', size: 16, fill: '#e7e6c9', align: 'left', glow: false });
    }
    ctx.fillStyle = '#173d4933'; for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
    feed.needsUpdate = true;
  }
  const originalX = figure.position.x;
  let seen = false, away = 0, cooldown = cfg.headCooldown, feedTime = cfg.feedSeconds, figureTime = cfg.silhouetteSeconds, showing = 0, corridor = false, active = true;
  function reset(): void {
    seen = false; away = 0; cooldown = cfg.headCooldown; feedTime = cfg.feedSeconds;
    figureTime = cfg.silhouetteSeconds; showing = 0; corridor = false;
    headNode.rotation.y = 0; figureNode.visible = false; figureNode.position.x = originalX; drawFeed(false);
  }
  function view(object: THREE.Vector3 | THREE.Object3D): { distance: number; dot: number } {
    if (isVector3(object)) position.copy(object); else object.getWorldPosition(position);
    offset.subVectors(position, player.position); offset.y -= player.eyeHeight ?? feel.player.eyeHeight;
    const distance = offset.length(); return { distance, dot: forward.dot(offset.normalize()) };
  }
  reset();
  return {
    update(dt) {
      if (look.runtime.horror === false || !atmosphere.ambient.enabled) { if (active) reset(); active = false; return; }
      active = true;
      if (!map.zones.atrium?.open) return;
      forward.set(-Math.sin(player.yaw) * Math.cos(player.pitch ?? 0), Math.sin(player.pitch ?? 0), -Math.cos(player.yaw) * Math.cos(player.pitch ?? 0));
      const gaze = view(headNode);
      if (gaze.distance > cfg.range) { figure.visible = false; showing = 0; return; }
      cooldown = Math.max(0, cooldown - dt); feedTime -= dt; figureTime -= dt;
      if (gaze.dot > cfg.seenDot) { seen = true; away = 0; }
      else if (gaze.dot < cfg.hiddenDot) away += dt;
      else away = 0;
      if (rounds.inBreak && seen && away >= cfg.awaySeconds && cooldown <= 0) {
        headNode.rotation.y = headNode.rotation.y ? 0 : cfg.headAngle; cooldown = cfg.headCooldown; away = 0;
      }
      if (rounds.inBreak && feedTime <= 0) {
        const watched = screenPositions.some(p => view(p).dot > cfg.hiddenDot);
        if (!watched) { corridor = !corridor; drawFeed(corridor); feedTime = cfg.feedSeconds; }
      }
      const distant = view(figureNode);
      if (showing > 0) {
        showing -= dt; figureNode.visible = showing > 0 && distant.dot > cfg.seenDot && distant.distance >= cfg.silhouetteMinRange;
        figureNode.position.x = originalX + cfg.silhouetteDrift * (1 - Math.max(0, showing) / cfg.silhouetteDuration);
      } else if (rounds.inBreak && figureTime <= 0 && distant.dot > cfg.seenDot && distant.distance >= cfg.silhouetteMinRange && distant.distance <= cfg.range) {
        showing = cfg.silhouetteDuration; figureNode.visible = true; figureTime = cfg.silhouetteSeconds;
      }
    },
    reset,
  };
}
