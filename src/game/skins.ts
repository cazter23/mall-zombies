// A run wears the locker choices it started with. Continue restores those choices,
// even if the locker has since changed. Unlocks and preferences stay in skinSave.
import { skins, gunSkin } from '../config/skins.ts';
import type { SkinSaveController } from './skinSave.ts';

/** The run's equipped skin choices, by gun id (the serialized snapshot shape). */
export type SkinsSnapshot = Record<string, string>;

/** Options supplied to createSkins. */
export interface SkinsOptions {
  save: Pick<SkinSaveController, 'unlocked' | 'snapshot'>;
}

/** The skins controller returned by createSkins. */
export interface SkinsController {
  skinFor(gunId: string): string;
  serialize(): SkinsSnapshot;
  restore(choices?: Record<string, string | undefined>): void;
  reset(): void;
}

export function createSkins({ save }: SkinsOptions): SkinsController {
  let worn: Record<string, string> = {};
  const valid = (gunId: string, skinId: string | undefined): string =>
    (skinId !== undefined && gunSkin(gunId, skinId) && save.unlocked(gunId, skinId) ? skinId : 'default');
  function restore(choices: Record<string, string | undefined> = {}): void {
    worn = Object.fromEntries(Object.keys(skins).map((id): [string, string] => [id, valid(id, choices?.[id])]));
  }
  function reset(): void { restore(save.snapshot().equipped); }
  reset();
  return {
    skinFor: (gunId) => worn[gunId] ?? 'default',
    serialize: () => ({ ...worn }),
    restore,
    reset,
  };
}
