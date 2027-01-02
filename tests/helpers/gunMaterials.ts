import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type * as THREE from 'three';
import { weapons } from '../../src/config/weapons.ts';
import { skins } from '../../src/config/skins.ts';
import type { SkinConfig } from '../../src/config/skins.ts';
import { buildWeaponModel, buildWeaponDisplay } from '../../src/weapons/models/index.ts';

export type CanvasCommand = [PropertyKey, ...unknown[]];

export interface MockCanvas {
  width: number;
  height: number;
  commands: CanvasCommand[];
  getContext(): Record<PropertyKey, unknown>;
}

export interface MockCanvasDocument {
  createElement(): MockCanvas;
}

export interface CapturedTexture {
  colorSpace: string;
  commands: CanvasCommand[] | undefined;
}

export interface CapturedMaterial {
  name: string;
  color: string | null;
  emissive: string | null;
  type: string;
  roughness: number | null;
  metalness: number | null;
  emissiveIntensity: number | null;
  opacity: number;
  transparent: boolean;
  flatShading: boolean | null;
  side: THREE.Side;
  texture: CapturedTexture | null;
}

export interface CapturedNode {
  name: string;
  type: string;
  parent: number | null;
  position: number[];
  rotation: THREE.EulerTuple;
  scale: number[];
  visible: boolean;
  geometry?: string;
  materials?: CapturedMaterial[];
}

export interface CapturedGunPair {
  model: CapturedNode[];
  display: CapturedNode[];
}

export interface CaptureGunsOptions {
  canvas?: boolean;
  recolours?: Record<string, SkinConfig[]>;
}

interface MaterialWithFields extends THREE.Material {
  color?: THREE.Color;
  emissive?: THREE.Color;
  roughness?: number;
  metalness?: number;
  emissiveIntensity?: number;
  flatShading?: boolean;
  map?: {
    colorSpace: string;
    image?: { commands?: CanvasCommand[] };
  } | null;
}

function isMesh(node: THREE.Object3D): node is THREE.Mesh {
  return 'isMesh' in node && Boolean(node.isMesh);
}

function canvasDocument(): MockCanvasDocument {
  return {
    createElement(): MockCanvas {
      const commands: CanvasCommand[] = [];
      const context = new Proxy<Record<PropertyKey, unknown>>({}, {
        get: (target, key) => target[key] ?? ((...args: unknown[]) => commands.push([key, ...args])),
        set(target, key, value) {
          target[key] = value;
          commands.push([key, value]);
          return true;
        },
      });
      return { width: 0, height: 0, commands, getContext: () => context };
    },
  };
}

function geometryHash(geometry: THREE.BufferGeometry): string {
  const hash = createHash('sha256');
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    hash.update(name);
    hash.update(Buffer.from(attribute.array.buffer, attribute.array.byteOffset, attribute.array.byteLength));
  }
  if (geometry.index) hash.update(Buffer.from(geometry.index.array.buffer));
  return hash.digest('hex');
}

function materialRecord(raw: THREE.Material): CapturedMaterial {
  const material = raw as MaterialWithFields;
  return {
    name: material.name,
    color: material.color?.getHexString() ?? null,
    emissive: material.emissive?.getHexString() ?? null,
    type: material.type,
    roughness: material.roughness ?? null,
    metalness: material.metalness ?? null,
    emissiveIntensity: material.emissiveIntensity ?? null,
    opacity: material.opacity,
    transparent: material.transparent,
    flatShading: material.flatShading ?? null,
    side: material.side,
    texture: material.map ? {
      colorSpace: material.map.colorSpace,
      commands: material.map.image?.commands,
    } : null,
  };
}

export function captureGun(root: THREE.Object3D): CapturedNode[] {
  const nodes: Array<{ object: THREE.Object3D; record: CapturedNode }> = [];
  root.traverse((node) => {
    const record: CapturedNode = {
      name: node.name, type: node.type,
      parent: node.parent ? nodes.findIndex((item) => item.object === node.parent) : null,
      position: node.position.toArray(), rotation: node.rotation.toArray(), scale: node.scale.toArray(),
      visible: node.visible,
    };
    if (isMesh(node)) {
      record.geometry = geometryHash(node.geometry);
      record.materials = (Array.isArray(node.material) ? node.material : [node.material]).map(materialRecord);
    }
    nodes.push({ object: node, record });
  });
  return nodes.map(({ record }) => record);
}

export function captureGuns({ canvas = false, recolours = {} }: CaptureGunsOptions = {}): Record<string, CapturedGunPair> {
  if (canvas) {
    (globalThis as unknown as { document?: MockCanvasDocument }).document = canvasDocument();
  }
  Object.assign(skins, recolours);
  const originalDefinitions = JSON.stringify(weapons);
  const result = Object.fromEntries(Object.entries(weapons).map(([id, def]) => {
    const model = buildWeaponModel(def, recolours[id]?.[0]?.id);
    return [id, { model: captureGun(model.root), display: captureGun(buildWeaponDisplay(def)) }];
  }));
  if (JSON.stringify(weapons) !== originalDefinitions) throw new Error('Model construction mutated weapon config');
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const request = JSON.parse(readFileSync(0, 'utf8') || '{}') as CaptureGunsOptions;
  process.stdout.write(JSON.stringify(captureGuns(request)));
}
