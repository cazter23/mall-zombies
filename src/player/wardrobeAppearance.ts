import * as THREE from 'three';
import { wardrobeLook } from '../config/wardrobe.js';
import type { EventBus, WardrobeChangeEvent } from '../game/events.ts';

// The wool tile is generated once per viewmodel/body. A wavy braid and fine ribs read as cable knit.
export function knitTile(repeatX = 4, repeatY = 3): THREE.DataTexture {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wave = Math.sin(y / size * Math.PI * 2) * 2.3;
      const braid = Math.max(0, Math.cos((x + wave) * Math.PI / 4), Math.cos((x - wave + 2) * Math.PI / 4));
      const shade = Math.round(150 + 65 * braid + 24 * Math.cos((x + y) * Math.PI / 2));
      const offset = (y * size + x) * 4;
      pixels.set([shade, shade, shade, 255], offset);
    }
  }
  const tile = new THREE.DataTexture(pixels, size, size);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.repeat.set(repeatX, repeatY);
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}

export type SleevePart = 'sleeve' | 'forearm' | 'cuff' | 'stripe' | 'gold' | 'badge' | 'tape';

export type SleeveStyle = Partial<Record<SleevePart, THREE.Material | false>>;

/** Callable sleeve restyler, with .add(root) for models attached to the rig later. */
export interface SleeveStyler {
  (item: string | null): void;
  add(root: THREE.Object3D): void;
}

export function createSleeveStyler(rig: THREE.Object3D): SleeveStyler {
  const tagged: { part: THREE.Object3D; material: THREE.Material | THREE.Material[]; visible: boolean }[] = [];
  const scan = (root: THREE.Object3D): void => root.traverse((part) => {
    if (part.userData.sleevePart) tagged.push({ part, material: (part as THREE.Mesh).material, visible: part.visible });
  });
  scan(rig);
  let worn: string | null = null;
  const wool = knitTile();
  const cloth = (color: number, options?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...options });
  const knit = cloth(wardrobeLook.knit.wool, { map: wool });
  const trim = cloth(wardrobeLook.knit.trim);
  const cuff = cloth(wardrobeLook.knit.cuff, { map: wool });
  const vest = cloth(wardrobeLook.vest.cloth);
  const tape = cloth(wardrobeLook.vest.tape, { emissive: wardrobeLook.vest.tape, emissiveIntensity: 0.25 });
  const styles: Record<string, SleeveStyle> = {
    cardigan: { sleeve: knit, forearm: knit, cuff, stripe: trim, gold: cuff, badge: false },
    hiVisVest: { sleeve: vest, cuff: vest, stripe: tape, gold: vest, tape },
  };
  function wear(item: string | null): void {
    worn = item;
    const style = item !== null ? styles[item] : undefined;
    for (const { part, material, visible } of tagged) {
      const look = style?.[part.userData.sleevePart as SleevePart];
      if ((part as THREE.Mesh).isMesh) (part as THREE.Mesh).material = look || material;
      part.visible = look === false ? false : visible || !!look;
    }
  }
  /** A model added to the rig later (a skinned gun built on first use): it gets the sleeves being worn. */
  wear.add = (root: THREE.Object3D): void => { scan(root); wear(worn); };
  return wear;
}

/** The body and viewmodel parts the Wardrobe appearance writes to. */
export interface WardrobeBody {
  setClothes(slot: string, item: string | null): void;
  setShoes(item: string | null): void;
}

export interface WardrobeViewmodel {
  setSleeves(item: string | null): void;
  setMeleeWear(item: string | null): void;
}

export interface WardrobeAppearance {
  body: WardrobeBody;
  viewmodel: WardrobeViewmodel;
}

export type WardrobeAppearanceEvents = Pick<EventBus, 'on'>;

/** Browser-owned geometry follows the same events as the outfit rail. */
export function connectWardrobeAppearance(events: WardrobeAppearanceEvents, { body, viewmodel }: WardrobeAppearance): void {
  function wear({ slot, worn }: Pick<WardrobeChangeEvent, 'slot' | 'worn'>): void {
    if (slot === 'torso') viewmodel.setSleeves(worn);
    if (slot === 'feet') body.setShoes(worn);
    if (slot === 'accessory') viewmodel.setMeleeWear(worn);
    body.setClothes(slot, worn);
  }
  events.on('wardrobeChange', wear);
  events.on('runReset', () => {
    for (const slot of ['torso', 'feet', 'accessory']) wear({ slot, worn: null });
  });
}
