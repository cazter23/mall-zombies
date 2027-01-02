import { gunSkin } from '../config/skins.ts';
import type { SkinPaletteConfig } from '../config/skins.ts';
import { gunPaletteKeys, gunPaletteDefaults } from '../config/gunPalettes.ts';

export interface GunColors {
  bodyColor?: number;
  darkColor?: number;
  metalColor?: number;
  gripColor?: number;
  accentColor?: number;
  sightColor?: number;
  [key: string]: number | undefined;
}

export interface SkinColorViewmodel {
  bodyColor?: number;
  darkColor?: number;
  metalColor?: number;
  gripColor?: number;
  accentColor?: number;
  sightColor?: number;
  [key: string]: unknown;
}

export interface SkinColorWeaponDef {
  id: string;
  viewmodel?: SkinColorViewmodel;
}

const paletteKeyTable: Record<string, Record<string, string> | undefined> = gunPaletteKeys;
const paletteDefaultTable: Record<string, Record<string, number> | undefined> = gunPaletteDefaults;

function readPaletteRole(palette: Partial<SkinPaletteConfig>, role: string): number | undefined {
  switch (role) {
    case 'body': return palette.body;
    case 'dark': return palette.dark;
    case 'metal': return palette.metal;
    case 'grip': return palette.grip;
    case 'accent': return palette.accent;
    case 'sight': return palette.sight;
    case 'ammo': return palette.ammo;
    case 'emitter': return palette.emitter;
    case 'screen': return palette.screen;
    case 'glass': return palette.glass;
    default: return undefined;
  }
}

/** Resolve the model's colour keys from its defaults and a gun-specific base coat. */
export function resolveGunColors(def: SkinColorWeaponDef, skinId?: string | null): GunColors {
  const vm = def.viewmodel ?? {};
  const palette: Partial<SkinPaletteConfig> = skinId ? (gunSkin(def.id, skinId)?.palette ?? {}) : {};
  const colors: GunColors = {
    bodyColor: palette.body ?? vm.bodyColor,
    darkColor: palette.dark ?? vm.darkColor ?? vm.gripColor,
    metalColor: palette.metal ?? vm.metalColor,
    gripColor: palette.grip ?? vm.gripColor ?? vm.darkColor,
    accentColor: palette.accent ?? vm.accentColor,
    sightColor: palette.sight ?? vm.sightColor,
  };
  for (const [key, role] of Object.entries(paletteKeyTable[def.id] ?? {})) {
    const rawVm = vm[key];
    colors[key] = readPaletteRole(palette, role)
      ?? (typeof rawVm === 'number' ? rawVm : undefined)
      ?? (key === 'emitterColor' ? vm.sightColor : paletteDefaultTable[def.id]?.[key]);
  }
  return colors;
}
