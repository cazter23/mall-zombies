// =============================================================================
// SAVE & QUIT (game/saveGame.ts): one save slot, Black Ops 6 style.
//   version     bump it whenever what a system saves changes shape (or a feature that saves is renamed): an older save
//               is then dropped with a notice instead of being half-loaded. Map features are saved by name, so adding,
//               removing or reordering map.features needs no bump.
//   storageKey  the localStorage key of the one slot.
//   reasons     why the pause menu's Save & Quit is greyed out (the button shows the text).
// =============================================================================
export interface SaveReasonsConfig {
  noRound: string;
  dead: string;
  hurt: string;
  shiftComplete: string;
  blocked: string;
  full: string;
}

export interface SaveLoadedPaConfig {
  kicker: string;
  text: string;
}

export interface SaveConfig {
  version: number;
  storageKey: string;
  reasons: SaveReasonsConfig;
  loadedPa: SaveLoadedPaConfig;
  droppedNotice: string;
  newerNotice: string;
}

export const save: SaveConfig = {
  version: 11, // 11: Boss Rush & per-run rules (saveSteps gained 'mode' and 'runRules', so older builds must not load Boss Rush saves into the whole mall);
  //             10: the integration of three branches that each bumped to 9 on their own (one number above all of them):
  //             trimmed 10-type incentives + jackpot tier (powerUps saves lastWasJackpot and jackpotRotation); Flash Sales
  //             save pending teasers and Doorbuster targets, pricing saves per-item discounts; stats gained ownBlastDamage
  //             (the Hi-Vis Vest's blast-proofing: an older save restored into it lost the vest's factor);
  //             8: hazards phases 2-4 merged into main (map.features gained the Fryer Blast, Fire Sprinklers and PA System Lure
  //             switches); 7: Kiosk Kevin's five carts (the kiosk feature saves where he is), Lost and Found and the Return
  //             quest (map.features gained lost property and NO REFUNDS signs, and a 'returnQuest' save step);
  //          6: the challenges step saves the weapon skin feats' run state; 5: Returns Desk appended to map.features
  storageKey: 'sunsetGalleria.save',
  reasons: {
    noRound: 'Not clocked in yet',
    dead: 'No longer employed',
    hurt: 'Full health needed',
    shiftComplete: 'Shift complete',
    blocked: 'This browser blocks saving', // (storage is switched off for the page: a save would be lost with the tab)
    full: 'Save failed: storage is full', // (the write was refused; the next round may try again)
  },
  loadedPa: { kicker: 'Attention shoppers', text: 'Welcome back. Your shift resumes at round {round}.' },
  droppedNotice: 'Your saved shift was from an older version of the mall and has been discarded.',
  // A save written by a NEWER build than this one is left in its slot (that build can still continue it); the title says so.
  newerNotice: 'Your saved shift is from a newer version of the mall. It has been kept for that version.',
};
