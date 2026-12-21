// =============================================================================
// STUDIO TRACKS: the generated soundtrack MP3s (src/audio/tracks/*.mp3) imported
// as URLs so Vite serves them in dev/build and inlines them as data: URLs in the
// single-file build (tools/buildSingle.mjs).
// =============================================================================

import titleTheme from './tracks/titleTheme.mp3?url';
import afterClosing from './tracks/afterClosing.mp3?url';
import escalatorBossa from './tracks/escalatorBossa.mp3?url';
import foodCourtFunk from './tracks/foodCourtFunk.mp3?url';
import synthPromenade from './tracks/synthPromenade.mp3?url';
import waitingOnHold from './tracks/waitingOnHold.mp3?url';
import clearanceEvent from './tracks/clearanceEvent.mp3?url';
import bossJanitor from './tracks/bossJanitor.mp3?url';
import bossGuard from './tracks/bossGuard.mp3?url';
import bossManager from './tracks/bossManager.mp3?url';
import bossInfluencer from './tracks/bossInfluencer.mp3?url';
import lastCall from './tracks/lastCall.mp3?url';

export const studioTracks = {
  titleTheme,
  afterClosing,
  escalatorBossa,
  foodCourtFunk,
  synthPromenade,
  waitingOnHold,
  clearanceEvent,
  bossJanitor,
  bossGuard,
  bossManager,
  bossInfluencer,
  lastCall,
};

const BOSS_TRACK_IDS = {
  janitor: 'bossJanitor',
  guard: 'bossGuard',
  manager: 'bossManager',
  influencer: 'bossInfluencer',
  lastCustomer: 'lastCall',
};

export function bossTrackId(bossId) {
  return BOSS_TRACK_IDS[bossId] ?? null;
}
