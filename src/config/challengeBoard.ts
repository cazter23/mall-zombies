// =============================================================================
// CHALLENGES: the title screen's Challenges tab (ui/challengeBoard.js) and the in-run challenge tracker (ui/challengeTracker.js).
// Every challenge the game offers is listed by game/challengeCatalog.js, one CATEGORY per kind of reward (today: weapon finishes; later,
// other unlockables add a category there). The player PINS up to maxPins of them on the board; the tracker, when it is turned on in
// Settings (off by default), shows the pinned ones under the round counter for a few seconds whenever one of them moves.
// =============================================================================

export interface ChallengeBoardStorageConfig {
  key: string;
  version: number;
}

export interface ChallengeBoardLostFoundConfig {
  group: string;
  name: string;
  tag: string;
  text: (total: number) => string;
  progress: (found: number, total: number) => string;
  trackerTitle: string;
}

export interface ChallengeBoardThemeConfig {
  ink: string;
  paper: string;
  edge: string;
  stamp: string;
  selected: string;
  highlight: string;
  lockedPaper: string;
  lockedInk: string;
}

export interface ChallengeBoardTrackerConfig {
  label: string;
  showSeconds: number;
  failedSeconds: number;
  failed: string;
  title: (skinName: string, gunName: string) => string;
  sharedTitle: (skinName: string) => string;
  failSound: { name: string; volume: number };
}

export interface ChallengeBoardConfig {
  maxPins: number;
  storage: ChallengeBoardStorageConfig;
  menu: string;
  title: string;
  kicker: string;
  form: string;
  categories: Record<string, string>;
  lostFound: ChallengeBoardLostFoundConfig;
  closingGroup: string;
  slotTags: Record<number, string>;
  pin: string;
  pinned: string;
  done: string;
  pinCount: (count: number, max: number) => string;
  full: (max: number) => string;
  trackerOff: string;
  back: string;
  theme: ChallengeBoardThemeConfig;
  tracker: ChallengeBoardTrackerConfig;
}

export const challengeBoard: ChallengeBoardConfig = {
  maxPins: 3,
  storage: { key: 'sunsetGalleria.challengePins', version: 1 }, // the pins (game/challengePins.js); never progress, which lives with its reward

  // The board
  menu: 'Challenges',
  title: 'Performance objectives', kicker: 'Personnel · Goals you may set yourself',
  form: 'SG / HR · FORM 7-B',
  categories: { skins: 'Weapon finishes', collections: 'Collections' },
  // Collections: things found, not earned by a counter. Their progress lives in the Survival Guide's record.
  lostFound: {
    group: 'Lost property', name: 'Lost and Found', tag: 'Collection',
    text: (total) => `Recover all ${total} items of lost property hidden in the mall. One per area. No description is on file.`,
    progress: (found, total) => `${found} / ${total}`, trackerTitle: 'Lost property',
  },
  closingGroup: 'Closing Time', // the rewards every gun shares are listed once, here, not under each gun
  slotTags: { 1: 'Mastery', 2: 'Role', 3: 'Feat · one shift', 4: 'Reward · every gun', 5: 'Reward · every gun' },
  pin: 'Pin', pinned: 'Pinned', done: 'Done',
  pinCount: (count, max) => `Pinned ${count} / ${max}`,
  full: max => `You can pin ${max}. Unpin one first.`,
  trackerOff: 'The challenge tracker is off: turn it on under Settings › Interface to see your pins during a shift.',
  back: 'Back',
  theme: { ink: '#302b30', paper: '#f4ead7', edge: '#b8a98e', stamp: '#9a3f53', selected: '#e8d9c1', highlight: '#93556a', lockedPaper: '#dedbd4', lockedInk: '#625e59' },

  // The tracker (in a run)
  tracker: {
    label: 'Pinned challenges',
    showSeconds: 4,     // how long it stays up after a pinned challenge moves
    failedSeconds: 3,   // a lost attempt stays struck through this long, then drops off until its next attempt
    failed: 'Failed',
    title: (skinName, gunName) => `${skinName} · ${gunName}`,
    sharedTitle: skinName => `${skinName} · every gun`,
    failSound: { name: 'pageTurn', volume: 0.5 }, // soft: a line crossed out on a form
  },
};
