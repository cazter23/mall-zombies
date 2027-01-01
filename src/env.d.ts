/// <reference types="vite/client" />

import type * as THREE from 'three';
import type { GameInstance } from './game/createGame.ts';

export interface MallDebugHook {
  THREE: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  postProcessing: unknown;
  map: GameInstance['map'];
  world: GameInstance['map'];
  colliders: GameInstance['colliders'];
  arena: GameInstance['arena'];
  player: GameInstance['player'];
  stats: GameInstance['stats'];
  input: unknown;
  game: GameInstance['state'];
  hud: unknown;
  gun: GameInstance['gun'];
  effects: GameInstance['effects'];
  viewmodel: unknown;
  shootables: GameInstance['shootables'];
  body: unknown;
  zombies: GameInstance['zombies'];
  health: GameInstance['health'];
  melee: GameInstance['melee'];
  runStats: GameInstance['runStats'];
  death: GameInstance['death'];
  resetRun: GameInstance['resetRun'];
  gamepad: unknown;
  aimAssist: GameInstance['aimAssist'];
  wallet: GameInstance['wallet'];
  rounds: GameInstance['rounds'];
  sound: unknown;
  interactions: GameInstance['interactions'];
  g: GameInstance;
  screens: unknown;
  locker: unknown;
  skinSave: unknown;
  titleCamera: unknown;
  roomCulling: unknown;
  weapons: unknown;
  menus: {
    play(how: { pad?: boolean }): void;
    pauseRun(): void;
    freshRun(how: { pad?: boolean }): void;
    goToTitle(options?: { saved?: boolean }): void;
  };
  benchmark(): Promise<unknown>;
  lastBenchmark?: unknown;
  settings: unknown;
  lightPool: unknown;
  loop: unknown;
  idleSaver: unknown;
  vanLights: unknown;
  shaderWarmup: unknown;
  firstFrameGate: unknown;
  doorOpenView: unknown;
  movedWhileFrozen(): unknown[];
  step?: (ticks?: number) => void;
}

declare global {
  interface Window {
    __mall?: MallDebugHook;
  }
}
