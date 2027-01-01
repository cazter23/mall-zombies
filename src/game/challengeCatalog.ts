// Every challenge the game offers, for the Challenges board and the tracker (DOM-free). One CATEGORY per kind of reward: today the weapon
// finishes (config/skins.ts, counted by game/challenges.ts). Another unlockable adds its own category here, with entries of the same shape:
//   { id, category, group, name, tag, text, done(ctx), fraction(ctx), progress(ctx), track(ctx) }
// where ctx = { save, challenges, guideSave }: the skins' permanent record, the run's live counters, and the Survival Guide's record (which
// holds lost property). `id` is what game/challengePins.ts stores. An entry must cope with a ctx that lacks the record it reads.
import { skins, gunSkin, closingRewards, challengeText, locker as lockerWords } from '../config/skins.ts';
import type { SkinChallengeConfig, SkinConfig } from '../config/skins.ts';
import { weapons } from '../config/weapons.ts';
import type { WeaponDefinition } from '../weapons/gunStats.ts';
import { challengeBoard as cfg } from '../config/challengeBoard.ts';
import { lostFoundProgress } from './lostFound.ts';
import type { LostFoundProgress } from './lostFound.ts';
import { lostFound } from '../config/lostFound.ts';
import type { SkinSaveController } from './skinSave.ts';
import type { GuideSaveController } from './guideSave.ts';
import type { ChallengesController } from './challenges.ts';

/** The records a challenge reads: the permanent skin save, the run's live counters and the guide's record. */
export interface ChallengeContext {
  save: Pick<SkinSaveController, 'unlocked' | 'progress'>;
  challenges?: Pick<ChallengesController, 'attempt'> | null;
  guideSave?: Pick<GuideSaveController, 'found'> | null;
}

/** One line the challenge tracker shows for a pinned challenge. */
export interface ChallengeTrackLine {
  id: string;
  title: string;
  value: string;
  done: boolean;
}

/** One challenge on the board (a weapon finish or a collection). */
export interface ChallengeEntry {
  id: string;
  category: string;
  group: string;
  name: string;
  tag: string;
  text: string;
  gunId?: string;
  skinId?: string;
  done(ctx: ChallengeContext): boolean;
  fraction(ctx: ChallengeContext): number;
  progress(ctx: ChallengeContext): string;
  track(ctx: ChallengeContext): ChallengeTrackLine;
}

/** One group of challenges in the catalogue (a gun, the shared Closing Time rewards, or a collection). */
export interface ChallengeGroup {
  id: string;
  label: string;
  entries: ChallengeEntry[];
}

/** One category of challenges on the board. */
export interface ChallengeCategory {
  id: string;
  label: string;
  groups: ChallengeGroup[];
}

// A Closing Time reward belongs to every gun at once: one pin id, whichever gun's progress moved.
export const skinPinId = (gunId: string, skinId: string): string => (gunSkin(gunId, skinId)?.shared ? `skin:closing/${skinId}` : `skin:${gunId}/${skinId}`);

// A feat's tracker line: its `track` words with {value} = the attempt in progress (0 before it starts), {gun} and its own fields.
const fill = (template: string, challenge: SkinChallengeConfig, gunName: string, value: number): string => template.replace(/\{(\w+)\}/g, (_, field: string) =>
  (field === 'value' ? String(value) : field === 'gun' ? gunName : String(challenge[field])));

const weaponsById: Record<string, WeaponDefinition | undefined> = weapons;
const weaponName = (gunId: string): string => weaponsById[gunId]?.name ?? gunId;

function skinEntry(gunId: string, skin: SkinConfig): ChallengeEntry {
  const gunName = weaponName(gunId);
  const { challenge } = skin;
  const feat = skin.slot >= 3; // (a feat or a Closing Time reward: its progress is a best, or done / not yet)
  return {
    id: skinPinId(gunId, skin.id), category: 'skins', group: gunId, gunId, skinId: skin.id,
    name: skin.name, tag: cfg.slotTags[skin.slot], text: challengeText(challenge, gunName),
    done: ({ save }) => save.unlocked(gunId, skin.id),
    fraction: ({ save }) => save.progress(gunId, skin.id) / challenge.count,
    progress: ({ save }) => (feat ? lockerWords.featProgress : lockerWords.progress)(save.progress(gunId, skin.id), challenge.count),
    /** The tracker's line: the title, and how it stands now (a feat: the attempt in progress this run). */
    track({ save, challenges }) {
      const done = save.unlocked(gunId, skin.id);
      if (skin.shared) return { id: skinPinId(gunId, skin.id), title: cfg.tracker.sharedTitle(skin.name), value: done ? cfg.done : challenge.track ?? '', done };
      const value = done ? cfg.done : feat
        ? fill(challenge.track ?? '{value} / {count}', challenge, gunName, challenges?.attempt(gunId, skin.id)?.value ?? 0)
        : lockerWords.progress(save.progress(gunId, skin.id), challenge.count);
      return { id: skinPinId(gunId, skin.id), title: cfg.tracker.title(skin.name, gunName), value, done };
    },
  };
}

export const LOST_FOUND_PIN = 'collection:lostFound';
// Lost and Found: one entry for the whole collection (the items themselves are not listed: there are no hints).
function lostFoundEntry(): ChallengeEntry {
  const words = cfg.lostFound;
  const standing = ({ guideSave }: { guideSave?: Pick<GuideSaveController, 'found'> | null } = {}): Pick<LostFoundProgress, 'found' | 'total' | 'complete'> =>
    (guideSave ? lostFoundProgress(guideSave) : { found: 0, total: lostFound.items.length, complete: false });
  return {
    id: LOST_FOUND_PIN, category: 'collections', group: 'lostFound',
    name: words.name, tag: words.tag, text: words.text(lostFound.items.length),
    done: (ctx) => standing(ctx).complete,
    fraction: (ctx) => { const { found, total } = standing(ctx); return found / total; },
    progress: (ctx) => { const { found, total } = standing(ctx); return words.progress(found, total); },
    track(ctx) {
      const { found, total, complete } = standing(ctx);
      return { id: LOST_FOUND_PIN, title: words.trackerTitle, value: complete ? cfg.done : words.progress(found, total), done: complete };
    },
  };
}

let catalog: ChallengeCategory[] | null = null;
/** [{ id, label, groups: [{ id, label, entries }] }], built once. */
export function challengeCatalog(): ChallengeCategory[] {
  catalog ??= [{
    id: 'skins', label: cfg.categories.skins,
    groups: [...Object.entries(skins).map(([gunId, list]): ChallengeGroup => ({
      id: gunId, label: weaponName(gunId), entries: list.filter(skin => skin.challenge && !skin.shared).map(skin => skinEntry(gunId, skin)),
    })), {
      // The rewards every gun shares, listed once: they unlock together, so one entry reads the first gun's record.
      id: 'closing', label: cfg.closingGroup,
      entries: closingRewards.map((reward) => {
        const firstGun = Object.keys(skins)[0];
        return skinEntry(firstGun, gunSkin(firstGun, reward.id) ?? reward);
      }),
    }],
  }, {
    id: 'collections', label: cfg.categories.collections,
    groups: [{ id: 'lostFound', label: cfg.lostFound.group, entries: [lostFoundEntry()] }],
  }];
  return catalog;
}

/** The entry with this id, or null (a pin the catalogue no longer knows). */
export function catalogEntry(id: string): ChallengeEntry | null {
  for (const category of challengeCatalog()) for (const group of category.groups) for (const entry of group.entries) if (entry.id === id) return entry;
  return null;
}
