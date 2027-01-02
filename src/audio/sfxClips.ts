// =============================================================================
// CC0 SFX CLIPS: curated public-domain MP3 one-shots (src/audio/sfx/*.mp3)
// imported as ?url assets so Vite serves them in dev/build and inlines them
// as data: URLs in tools/buildSingle.mjs. Passed into createSound({ sfxClips })
// from src/main.js so headless Node tests never hit Vite ?url imports.
//
// Each entry maps a sound key in config/audio.js (or config/gunSounds.js) to:
//   urls:       array of variant URLs (random pick avoiding immediate repeats)
//   gain:       absolute linear gain for the -1.5 dBFS-normalized sample (bypasses synth recipe.volume & drive)
//   layerParts: optional array of named synth layer parts (e.g. ['tail'], ['mech']) to play underneath the sample
// Missing/undecoded clips fall back seamlessly to the synthesized recipe.
// =============================================================================

// Category 1: Zombie & enemy vocals
import shopperGroan_1 from './sfx/shopperGroan_1.mp3?url';
import shopperGroan_2 from './sfx/shopperGroan_2.mp3?url';
import shopperGroan_3 from './sfx/shopperGroan_3.mp3?url';
import shopperGroan_4 from './sfx/shopperGroan_4.mp3?url';
import zombieLunge_1 from './sfx/zombieLunge_1.mp3?url';
import zombieLunge_2 from './sfx/zombieLunge_2.mp3?url';
import zombieLunge_3 from './sfx/zombieLunge_3.mp3?url';
import walkerHuff_1 from './sfx/walkerHuff_1.mp3?url';
import walkerHuff_2 from './sfx/walkerHuff_2.mp3?url';
import walkerPant_1 from './sfx/walkerPant_1.mp3?url';
import walkerPant_2 from './sfx/walkerPant_2.mp3?url';
import mascotHowl_1 from './sfx/mascotHowl_1.mp3?url';
import mascotHowl_2 from './sfx/mascotHowl_2.mp3?url';

// Category 2: Physical impacts, doors & mall foley
import mascotThump_1 from './sfx/mascotThump_1.mp3?url';
import mascotThump_2 from './sfx/mascotThump_2.mp3?url';
import cartCrash_1 from './sfx/cartCrash_1.mp3?url';
import cartCrash_2 from './sfx/cartCrash_2.mp3?url';
import cartRattle_1 from './sfx/cartRattle_1.mp3?url';
import cartRattle_2 from './sfx/cartRattle_2.mp3?url';
import sentryBreak_1 from './sfx/sentryBreak_1.mp3?url';
import sentryBreak_2 from './sfx/sentryBreak_2.mp3?url';
import shutterLatch_1 from './sfx/shutterLatch_1.mp3?url';
import shutterBolt_1 from './sfx/shutterBolt_1.mp3?url';
import shutterRattle_1 from './sfx/shutterRattle_1.mp3?url';
import shutterStopHeavy_1 from './sfx/shutterStopHeavy_1.mp3?url';
import mannequinClick_1 from './sfx/mannequinClick_1.mp3?url';
import mannequinClick_2 from './sfx/mannequinClick_2.mp3?url';
import leverClunk_1 from './sfx/leverClunk_1.mp3?url';
import looseSignRattle_1 from './sfx/looseSignRattle_1.mp3?url';

// Category 3: Fireworks, bangs & mall props
import bottleRocketLaunch_1 from './sfx/bottleRocketLaunch_1.mp3?url';
import bottleRocketBurst_1 from './sfx/bottleRocketBurst_1.mp3?url';
import bottleRocketBurst_2 from './sfx/bottleRocketBurst_2.mp3?url';
import balloonPop_1 from './sfx/balloonPop_1.mp3?url';
import balloonPop_2 from './sfx/balloonPop_2.mp3?url';
import sodaBurst_1 from './sfx/sodaBurst_1.mp3?url';
import pageTurn_1 from './sfx/pageTurn_1.mp3?url';

// Category 4: Mechanical reloads & dry-fire
import reloadOut_1 from './sfx/reloadOut_1.mp3?url';
import reloadIn_1 from './sfx/reloadIn_1.mp3?url';
import reloadReady_1 from './sfx/reloadReady_1.mp3?url';
import reloadRack_1 from './sfx/reloadRack_1.mp3?url';
import dryClick_1 from './sfx/dryClick_1.mp3?url';

// Gains below are ABSOLUTE linear gains for -1.5 dBFS-normalized MP3s: audio/sound.js
// routes CC0 clips around synth recipe.volume and recipe.drive so levels stay consistent.
export const sfxClips = {
  // Zombie & enemy vocals (further scaled by soundStage distance & occlusion)
  shopperGroan: { urls: [shopperGroan_1, shopperGroan_2, shopperGroan_3, shopperGroan_4], gain: 0.55 },
  zombieLunge: { urls: [zombieLunge_1, zombieLunge_2, zombieLunge_3], gain: 0.6 },
  walkerHuff: { urls: [walkerHuff_1, walkerHuff_2], gain: 0.48 },
  walkerPant: { urls: [walkerPant_1, walkerPant_2], gain: 0.55 },
  mascotHowl: { urls: [mascotHowl_1, mascotHowl_2], gain: 0.65 },

  // Physical impacts, doors & mall foley
  mascotThump: { urls: [mascotThump_1, mascotThump_2], gain: 0.48 },
  cartCrash: { urls: [cartCrash_1, cartCrash_2], gain: 0.75 },
  cartRattle: { urls: [cartRattle_1, cartRattle_2], gain: 0.62, layerParts: ['mech'] }, // keeps only the forklift warning beeps
  sentryBreak: { urls: [sentryBreak_1, sentryBreak_2], gain: 0.55 },
  shutterLatch: { urls: [shutterLatch_1], gain: 0.36 },
  shutterBolt: { urls: [shutterBolt_1], gain: 0.42 },
  shutterRattle: { urls: [shutterRattle_1], gain: 0.14 },
  shutterStopHeavy: { urls: [shutterStopHeavy_1], gain: 0.48 },
  mannequinClick: { urls: [mannequinClick_1, mannequinClick_2], gain: 0.42 },
  leverClunk: { urls: [leverClunk_1], gain: 0.5 },
  looseSignRattle: { urls: [looseSignRattle_1], gain: 0.2 },

  // Fireworks, bangs & mall props
  bottleRocketLaunch: { urls: [bottleRocketLaunch_1], gain: 0.75 },
  bottleRocketBurst: { urls: [bottleRocketBurst_1, bottleRocketBurst_2], gain: 0.9 },
  balloonPop: { urls: [balloonPop_1, balloonPop_2], gain: 0.72 },
  sodaBurst: { urls: [sodaBurst_1], gain: 0.8, layerParts: ['tail'] }, // keeps only the soda fizz tail
  pageTurn: { urls: [pageTurn_1], gain: 0.32 },

  // Mechanical reloads & dry-fire (heavier metal weapons only; balanced across both BOGO mags)
  bogoReloadOut: { urls: [reloadOut_1], gain: 0.42 },
  rivetReloadOut: { urls: [reloadOut_1], gain: 0.45 },
  nailReloadOut: { urls: [reloadOut_1], gain: 0.45 },
  stargazerReloadOut: { urls: [reloadOut_1], gain: 0.45 },
  bogoReloadIn: { urls: [reloadIn_1], gain: 0.42 },
  rivetReloadIn: { urls: [reloadIn_1], gain: 0.46 },
  nailReloadIn: { urls: [reloadIn_1], gain: 0.46 },
  stargazerReloadIn: { urls: [reloadIn_1], gain: 0.46 },
  bogoReloadReady: { urls: [reloadReady_1], gain: 0.48 },
  stargazerReloadReady: { urls: [reloadReady_1], gain: 0.48 },
  rivetReloadReady: { urls: [reloadRack_1], gain: 0.5 },
  nailReloadReady: { urls: [reloadRack_1], gain: 0.5 },
  rivetDry: { urls: [dryClick_1], gain: 0.42 },
  nailDry: { urls: [dryClick_1], gain: 0.42 },
  stargazerDry: { urls: [dryClick_1], gain: 0.42 },
  bogoDry: { urls: [dryClick_1], gain: 0.4 },
};
