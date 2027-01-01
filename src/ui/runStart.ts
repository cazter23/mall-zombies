// =============================================================================
// RUN START: confirming a run mode on the title's chooser (ui/screens.js 'runMode'), or an arena on its Extra Modes list
// ('arenaMode'), starts the run.
// Browser-side wiring with no DOM of its own: main.ts hands it the game state, the screens, the settings store and
// its play() function, so it can be tested with stand-ins (tests/menus.test.js).
//
//   - The title has ALREADY reset the game (main.ts goToTitle), so starting from the chooser resets nothing more:
//     one reset per run, not two. (An arena is the exception: setArena resets once more, into the arena.)
//   - It stores the mode and asks to play, nothing else. With a controller play starts at once. With the mouse it
//     starts when the browser grants the pointer lock; until then the chooser stays up (never a "Fresh shift" pause
//     screen), and the player can click a mode again or go Back.
//   - The mode is remembered between sessions (the 'closingMode' setting, game/settings.ts) and focused next time; so is the
//     arena (the 'arenaChoice' setting: 'none' after a Directed / Classic run).
//
//   const runStart = createRunStart({ game, screens, settings, play, setArena, onStart })
//     setArena(id | null)    game/createGame.ts g.setArena: locks the run in an arena (or the whole mall)
//     onStart()              runs once play actually enters (pad: immediately; mouse: when pointer lock is granted)
//   runStart.acceptsLock()        may a pointer lock that just arrived start play? (main.ts's lock handler asks)
//   runStart.commitPendingStart() applies a pending chooser selection right before entering play on pointer lock
//   runStart.clearPending()       discards any unconfirmed selection (e.g. returning to Title or Continue)
// =============================================================================

import type { SettingsController } from '../game/settings.ts';
import type { GameMode, GameSetModeOptions } from '../game/createGame.ts';

export interface RunStartGameState {
  closingMode?: string | null;
  arena?: string | null;
}

export interface RunStartChoice {
  mode?: string | null;
  arena?: string | null;
  pad?: boolean;
}

export interface RunStartScreens {
  readonly current: string | null;
  readonly startRequested: boolean;
  setRunMode(mode: unknown): void;
  setArenaChoice?(id: unknown): void;
  on(action: 'startRun', fn: (choice: RunStartChoice) => void): void;
}

export interface RunStartOptions {
  game: RunStartGameState;
  screens: RunStartScreens;
  settings: SettingsController;
  play: (how: { pad?: boolean }) => void;
  setArena?: (id?: string | null) => unknown;
  setMode?: ((mode?: GameMode, options?: GameSetModeOptions) => unknown) | null;
  onStart?: (() => void) | null;
}

export interface RunStartController {
  acceptsLock(): boolean;
  commitPendingStart(): boolean;
  clearPending(): void;
}

interface PendingStart {
  mode: string | null | undefined;
  arena: string | null;
}

export function createRunStart({
  game,
  screens,
  settings,
  play,
  setArena = (id) => { game.arena = id; },
  setMode = null,
  onStart = null,
}: RunStartOptions): RunStartController {
  const savedBossRush = settings.get('bossRushChoice') === true;
  screens.setRunMode(savedBossRush ? 'bossRush' : settings.get('closingMode'));
  const savedArenaValue = settings.get('arenaChoice');
  const savedArena = typeof savedArenaValue === 'string' ? savedArenaValue : null;
  screens.setArenaChoice?.(savedArena === 'none' ? null : savedArena);

  let pending: PendingStart | null = null;

  function applyPending(): boolean {
    if (!pending) return false;
    const { mode, arena } = pending;
    pending = null;
    if (arena) {
      if (setMode) setMode('arena', { arena });
      else setArena(arena);
    } else if (mode === 'bossRush') {
      if (setMode) setMode('bossRush');
      else setArena(null);
    } else {
      if (setMode) setMode('standard');
      else setArena(null);
    }
    onStart?.();
    return true;
  }

  screens.on('startRun', ({ mode, arena = null, pad }) => {
    if (arena) {
      settings.set('arenaChoice', arena);
      settings.set('bossRushChoice', false);
      screens.setArenaChoice?.(arena);
    } else if (mode === 'bossRush') {
      settings.set('bossRushChoice', true);
      settings.set('arenaChoice', 'none');
      screens.setRunMode('bossRush');
      screens.setArenaChoice?.(null);
    } else {
      game.closingMode = mode;
      settings.set('closingMode', mode);
      settings.set('bossRushChoice', false);
      settings.set('arenaChoice', 'none');
      screens.setRunMode(mode);
      screens.setArenaChoice?.(null);
    }
    pending = { mode, arena };
    if (pad) {
      applyPending();
      play({ pad });
    } else {
      play({ pad });
      // If play() entered playing synchronously (e.g. tests whose play() stand-in calls screens.show(null)),
      // commit immediately; in the browser, wait for commitPendingStart() once pointer lock is granted.
      if (pending && screens.current === null) applyPending();
    }
  });

  return {
    // Over the title nothing asked for the mouse. Over the chooser (or the arena list) only a lock that follows a confirmed
    // choice counts: a late grant after Back (or after returning to the chooser without choosing) is given back.
    acceptsLock() {
      if (screens.current === 'title') {
        pending = null;
        return false;
      }
      if ((screens.current === 'runMode' || screens.current === 'arenaMode') && !screens.startRequested) {
        pending = null;
        return false;
      }
      return true;
    },
    commitPendingStart() {
      const fromChooser = (screens.current === 'runMode' || screens.current === 'arenaMode') && screens.startRequested;
      if (!fromChooser) {
        pending = null;
        return false;
      }
      return applyPending();
    },
    clearPending() {
      pending = null;
    },
  };
}
