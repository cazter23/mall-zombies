// =============================================================================
// THE ARMORY BENCH (debug mode: part of the test range, maps/testRange/testRange.js). Hold F at the bench and a form opens (benchForm.js:
// pages of columns, everything free and applied the moment you confirm), through the same code the game uses:
//   Gun          the gun (gun.give: any gun, claw-only ones too) · Extended Warranty tier · Warranty Renewals   (weapons/upgrades.ts)
//   Attachments  one column per slot (barrel, sight, magazine, grip): None, or an attachment that fits the gun in hand
//   Build        Stuffing (None = no build) · Heart · quality: a finished Build-A-Blaster build, made as the ritual makes it
//                (game/features/workshopRitual.js collect: the quality's gun boost and the stuffing's tracer colour are real)
//   Wardrobe     one column per slot: buy and wear (game/wardrobe.js)
//   Equipment    the Lethal and Tactical pockets, full (game/equipment.js refill) · Bubble Wrap layers (player/health.ts)
// The gun in your hands changes when the form closes (the gun holds still while a menu is open).
//
//   const armory = createArmory({ position })   the bench's buy spot (its buy side faces north, toward the range)
//   armory.connect({ input, state, events, sound, gun, wardrobe, equipment, health, player, interactions }); the rest: benchForm.js
// =============================================================================

import * as THREE from 'three';
import { weapons } from '../../config/weapons.ts';
import { upgrades } from '../../config/upgrades.ts';
import { economy } from '../../config/economy.ts';
import { workshopStuffings, workshopHearts, workshopRitual, qualityById, buildOf } from '../../config/workshop.ts';
import { wardrobeItems, wardrobeSlots } from '../../config/wardrobe.ts';
import { kiosk, productOf } from '../../config/kiosk.ts';
import { withTier, withRenewals, withAttachment, tierOf, renewalsOf, attachmentsOf, attachmentFits, buildModifiers } from '../../weapons/upgrades.ts';
import type { UpgradeMod } from '../../weapons/upgrades.ts';
import type { WeaponDefinition } from '../../weapons/gunStats.ts';
import type { WorkshopBuildConfig } from '../../config/workshop.ts';
import { createBenchForm } from './benchForm.ts';
import type { BenchForm, BenchFormColumn, BenchFormContext } from './benchForm.ts';

export interface ArmoryGun {
  readonly def: WeaponDefinition & { base?: WeaponDefinition };
  modsFor(id: string): UpgradeMod[] | null;
  setMods(id: string, mods: UpgradeMod[]): void;
  give(def: WeaponDefinition): unknown;
}

export interface ArmoryWardrobe {
  wearing(slot: string): string | null;
  buy(id: string): unknown;
  wear(id: string): unknown;
}

export interface ArmoryEquipment {
  readonly pockets: Record<string, { id: string | null }>;
  refill(id: string, charges: number): unknown;
}

export interface ArmoryHealth {
  readonly maxArmourLayers: number;
  readonly armour: readonly unknown[];
  restoreArmour(layers: number[]): unknown;
  addArmour(count: number): unknown;
}

export interface ArmoryContext extends BenchFormContext {
  gun: ArmoryGun;
  wardrobe: ArmoryWardrobe;
  equipment: ArmoryEquipment;
  health: ArmoryHealth;
}

export interface ArmoryOptions {
  position: THREE.Vector3;
}

const WEAPONS: Record<string, WeaponDefinition> = weapons;
const STUFFINGS: Record<string, { name: string; color: number }> = workshopStuffings;
const HEARTS: Record<string, { name: string }> = workshopHearts;
const WARDROBE_SLOTS: Record<string, string> = wardrobeSlots;

function armoryColumns(ctx: ArmoryContext): BenchFormColumn[] {
  const base = (): WeaponDefinition => WEAPONS[ctx.gun.def.id] ?? ctx.gun.def.base ?? ctx.gun.def; // (the gun in hand's config entry: mods are built on it)
  const mods = (): UpgradeMod[] => ctx.gun.modsFor(ctx.gun.def.id) ?? [];
  const setMods = (next: UpgradeMod[]): void => ctx.gun.setMods(ctx.gun.def.id, next);
  const build = (): WorkshopBuildConfig | null => buildOf(mods());

  function applyBuild(change: { stuffing?: string | null; heart?: string; quality?: string }): string {
    const existing = build();
    const stuffing = change.stuffing !== undefined ? change.stuffing : (existing?.stuffing ?? null);
    const heart = change.heart ?? existing?.heart ?? Object.keys(HEARTS)[0];
    const qualityId = change.quality ?? existing?.quality ?? 'regular';
    const rest = mods().filter((m) => m.id !== 'build');
    if (!stuffing) { setMods(rest); return 'No build'; }
    const quality = qualityById(qualityId) ?? workshopRitual.qualities[0];
    const modifiers = buildModifiers(base(), STUFFINGS[stuffing].color, quality.gun);
    const buildData: WorkshopBuildConfig = {
      ...(existing ?? { name: 'Range Gun', kills: 0, confirmed: 0 }),
      stuffing,
      heart,
      quality: quality.id,
    };
    setMods([...rest, { id: 'build', build: buildData, modifiers }]);
    return `${quality.name} ${STUFFINGS[stuffing].name} · ${HEARTS[heart].name}`;
  }

  const attachmentsIn = (slot: string): string[] => Object.entries(upgrades.attachments).filter(([, a]) => a.slot === slot).map(([id]) => id);
  const products = (pocket: string): string[] => Object.keys(kiosk.products).filter((id) => productOf(id)?.pocket === pocket);
  const needsBuild = (): { available?: boolean; note?: string } => (build() ? {} : { available: false, note: 'Pick a stuffing' });

  return [
    { page: 'Gun', id: 'gun', name: 'Gun', resetsCursors: true,
      options: () => Object.values(WEAPONS).map((w) => ({ id: w.id, name: w.name ?? w.id })),
      current: () => ctx.gun.def.id,
      apply: (id) => { ctx.gun.give(WEAPONS[id]); return `In hand: ${WEAPONS[id].name}`; } },
    { page: 'Gun', id: 'tier', name: 'Warranty',
      options: () => upgrades.tiers.map((t) => ({ id: t.id, name: t.name, color: t.color })),
      current: () => tierOf(mods()),
      apply: (id) => { setMods(withTier(base(), mods(), id)); return `Warranty: ${upgrades.tiers.find((t) => t.id === id)?.name ?? id}`; } },
    { page: 'Gun', id: 'renewals', name: 'Renewals',
      options: () => Array.from({ length: economy.upgrades.renewals.length + 1 }, (_, n) => ({ id: String(n), name: n ? `${n} renewal${n === 1 ? '' : 's'}` : 'None' })),
      current: () => String(renewalsOf(mods())),
      apply: (id) => { setMods(withRenewals(base(), mods(), Number(id))); return `Renewals: ${id}`; } },
    ...Object.keys(upgrades.attachmentSlots).map((slot): BenchFormColumn => ({ page: 'Attachments', id: `attachment:${slot}`, name: upgrades.attachmentSlots[slot].name,
      options: () => [{ id: 'none', name: 'None' }, ...attachmentsIn(slot).map((id) => ({
        id, name: upgrades.attachments[id].name, available: attachmentFits(base(), id), note: attachmentFits(base(), id) ? '' : 'Does not fit',
      }))],
      current: () => attachmentsOf(mods())[slot] ?? 'none',
      apply: (id) => {
        if (id === 'none') { setMods(mods().filter((m) => m.id !== `attachment:${slot}`)); return `${upgrades.attachmentSlots[slot].name}: none`; }
        setMods(withAttachment(base(), mods(), id));
        return `Fitted: ${upgrades.attachments[id].name}`;
      } })),
    { page: 'Build', id: 'stuffing', name: 'Stuffing',
      options: () => [{ id: 'none', name: 'No build' }, ...Object.entries(workshopStuffings).map(([id, s]) => ({ id, name: s.name, color: s.color }))],
      current: () => build()?.stuffing ?? 'none',
      apply: (id) => applyBuild({ stuffing: id === 'none' ? null : id }) },
    { page: 'Build', id: 'heart', name: 'Heart',
      options: () => Object.entries(workshopHearts).map(([id, h]) => ({ id, name: h.name, ...needsBuild() })),
      current: () => build()?.heart ?? null,
      apply: (id) => applyBuild({ heart: id }) },
    { page: 'Build', id: 'quality', name: 'Quality',
      options: () => workshopRitual.qualities.map((q) => ({ id: q.id, name: q.name, ...needsBuild() })),
      current: () => build()?.quality ?? null,
      apply: (id) => applyBuild({ quality: id }) },
    ...Object.keys(WARDROBE_SLOTS).map((slot): BenchFormColumn => ({ page: 'Wardrobe', id: `wardrobe:${slot}`, name: WARDROBE_SLOTS[slot],
      options: () => Object.entries(wardrobeItems).filter(([, item]) => item.slot === slot).map(([id, item]) => ({ id, name: item.shortName, color: item.color })),
      current: () => ctx.wardrobe.wearing(slot),
      apply: (id) => { if (!ctx.wardrobe.buy(id)) ctx.wardrobe.wear(id); return `Wearing: ${wardrobeItems[id].name}`; } })),
    ...['lethal', 'tactical'].map((pocket): BenchFormColumn => ({ page: 'Equipment', id: `pocket:${pocket}`, name: pocket === 'lethal' ? 'Lethal' : 'Tactical',
      options: () => products(pocket).map((id) => ({ id, name: productOf(id)!.name })),
      current: () => ctx.equipment.pockets[pocket].id,
      apply: (id) => { const product = productOf(id)!; ctx.equipment.refill(id, product.charges); return `${product.name} x${product.charges}`; } })),
    { page: 'Equipment', id: 'armour', name: 'Bubble Wrap',
      options: () => Array.from({ length: ctx.health.maxArmourLayers + 1 }, (_, n) => ({ id: String(n), name: n ? `${n} layer${n === 1 ? '' : 's'}` : 'None' })),
      current: () => String(ctx.health.armour.length),
      apply: (id) => { ctx.health.restoreArmour([]); ctx.health.addArmour(Number(id)); return `Bubble Wrap: ${id}`; } },
  ];
}

export function createArmory({ position }: ArmoryOptions): BenchForm<ArmoryContext> {
  return createBenchForm({
    position,
    normal: new THREE.Vector3(0, 0, -1),
    menu: 'armory',
    kicker: 'Test range · Armory bench · Free',
    prompt: {
      kind: 'armory', id: 'bench', label: 'Armory bench',
      detail: 'Any gun, warranty, attachments, build, wardrobe and equipment, free. Marks the run as a debug run.',
      title: (ctx) => `In hand: ${ctx.gun.def.name}`,
    },
    columns: armoryColumns,
  });
}
