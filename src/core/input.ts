// =============================================================================
// INPUT
// Tracks held keys, one-shot key presses, mouse movement, and pointer lock.
// Uses KeyboardEvent.code (physical key position), so WASD works on any layout.
// Controller buttons arrive here too (as 'PadA' etc., from core/gamepad.js), and
// gameplay asks for ACTIONS ("jump", "fire") mapped in config/controls.ts, so
// keyboard/mouse and controller work through the same calls.
// =============================================================================

import { bindings } from '../config/controls.ts';

export type ActionName =
  | 'forward' | 'back' | 'left' | 'right'
  | 'jump' | 'crouch' | 'prone' | 'sprint'
  | 'fire' | 'aim' | 'reload' | 'interact'
  | 'switchWeapon' | 'weapon1' | 'weapon2'
  | 'melee' | 'lethal' | 'tactical' | 'inspect' | 'minimap' | 'pause'
  | 'menuUp' | 'menuDown' | 'menuLeft' | 'menuRight' | 'menuConfirm' | 'menuBack'
  | 'uiUp' | 'uiDown' | 'uiLeft' | 'uiRight' | 'uiConfirm' | 'uiBack'
  | 'uiTabPrev' | 'uiTabNext' | 'uiScrollUp' | 'uiScrollDown'
  | 'uiOption' | 'uiOption2' | 'uiStart';

export type InputDevice = 'keyboard' | 'gamepad';

export interface StickVector {
  x: number;
  y: number;
}

export interface PointerLockTarget {
  requestPointerLock(): Promise<void> | void;
}

export type InputLockTarget = HTMLElement | PointerLockTarget | object | null | undefined;

export type LockChangeListener = (locked: boolean) => void;

export interface InputController {
  held: Set<string>;
  pressed: Set<string>;
  mouseDX: number;
  mouseDY: number;
  locked: boolean;
  lockListeners: LockChangeListener[];
  padMove: StickVector;
  padLook: StickVector;
  device: InputDevice;
  requestLock(): void;
  onLockChange(fn: LockChangeListener): void;
  isDown(code: string): boolean;
  consumePress(code: string): boolean;
  wasPressed(code: string): boolean;
  actionDown(action: ActionName): boolean;
  consumeAction(action: ActionName): boolean;
  actionPressed(action: ActionName): boolean;
  actionDownOn(action: ActionName, pad: boolean): boolean;
  actionPressedOn(action: ActionName, pad: boolean): boolean;
  moveAxis(): StickVector;
  endTick(): void;
  consumeMouse(): { dx: number; dy: number };
  clear(): void;
}

// Keys whose default browser behaviour (scrolling, etc.) we block while playing.
const GAME_KEYS = new Set(['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyC', 'KeyR', 'KeyV', 'Tab']);

// Chrome occasionally reports a huge mouse jump right after locking; ignore those.
const MAX_MOUSE_DELTA = 400;

export class Input implements InputController {
  lockTarget: InputLockTarget;
  held = new Set<string>(); // keys currently held down
  pressed = new Set<string>(); // keys pressed since the last game tick
  mouseDX = 0;
  mouseDY = 0;
  locked = false;
  lockListeners: LockChangeListener[] = [];

  // Controller sticks (filled in by core/gamepad.js): x = right, y = forward / up, -1..1.
  padMove: StickVector = { x: 0, y: 0 };
  padLook: StickVector = { x: 0, y: 0 };
  // Last device used: 'keyboard' (keyboard + mouse) or 'gamepad'. Drives prompts and aim assist.
  device: InputDevice = 'keyboard';

  constructor(lockTarget: InputLockTarget) {
    this.lockTarget = lockTarget;

    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (this.locked && GAME_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.held.add(e.code);
      this.device = 'keyboard';
    });

    window.addEventListener('keyup', (e: KeyboardEvent) => {
      this.held.delete(e.code);
    });

    // Mouse buttons are tracked like keys: 'Mouse0' = left, 'Mouse1' = middle, 'Mouse2' = right.
    // Only while locked, so the click that starts the game doesn't also fire a shot.
    document.addEventListener('mousedown', (e: MouseEvent) => {
      // Middle click is the Tactical throw: never let it start the browser's autoscroll (or paste), locked or not.
      if (e.button === 1) e.preventDefault();
      if (!this.locked) return;
      const code = `Mouse${e.button}`;
      this.pressed.add(code);
      this.held.add(code);
      this.device = 'keyboard';
    });
    document.addEventListener('mouseup', (e: MouseEvent) => {
      this.held.delete(`Mouse${e.button}`);
    });
    // Mouse wheel: each notch is a one-shot press 'WheelUp' / 'WheelDown' (weapon switching).
    document.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        if (!this.locked || e.deltaY === 0) return;
        this.pressed.add(e.deltaY < 0 ? 'WheelUp' : 'WheelDown');
        this.device = 'keyboard';
      },
      { passive: true },
    );
    document.addEventListener('contextmenu', (e: MouseEvent) => {
      if (this.locked) e.preventDefault();
    });

    // Losing focus (alt-tab) would otherwise leave keys "stuck" down.
    window.addEventListener('blur', () => this.clear());

    document.addEventListener('mousemove', (e: MouseEvent) => {
      if (!this.locked) return;
      if (Math.abs(e.movementX) > MAX_MOUSE_DELTA || Math.abs(e.movementY) > MAX_MOUSE_DELTA) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.device = 'keyboard';
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === (this.lockTarget as Element | null | undefined);
      this.clear();
      for (const fn of this.lockListeners) fn(this.locked);
    });
  }

  // Must be called from a user gesture (click). Browsers refuse otherwise, and
  // Chrome also refuses for ~1s right after pressing Esc; the player just clicks again.
  requestLock(): void {
    try {
      const target = this.lockTarget as PointerLockTarget;
      const result = target.requestPointerLock();
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(() => {});
      }
    } catch {
      /* ignored: user can click again */
    }
  }

  onLockChange(fn: LockChangeListener): void {
    this.lockListeners.push(fn);
  }

  isDown(code: string): boolean {
    return this.held.has(code);
  }

  // True once per physical key press (consumed by the first tick that asks).
  consumePress(code: string): boolean {
    if (!this.pressed.has(code)) return false;
    this.pressed.delete(code);
    return true;
  }

  // True if the key was pressed this tick, WITHOUT consuming it (other systems can still see it).
  wasPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  // --- Actions (see config/controls.ts) ---

  // Is any key/button bound to this action held?
  actionDown(action: ActionName): boolean {
    for (const code of bindings[action]) if (this.held.has(code)) return true;
    return false;
  }

  // Was it pressed this tick? Consumes the press (for every code bound to the action).
  consumeAction(action: ActionName): boolean {
    let hit = false;
    for (const code of bindings[action]) if (this.pressed.delete(code)) hit = true;
    return hit;
  }

  // Was it pressed this tick? Does NOT consume, so other systems still see it.
  actionPressed(action: ActionName): boolean {
    for (const code of bindings[action]) if (this.pressed.has(code)) return true;
    return false;
  }

  // The same two questions for ONE device: `pad` true = the controller's codes (Pad*), false = keyboard and mouse.
  // (The BOGO's two triggers: left mouse fires the left gun, but on a controller the left gun is LT, bound to 'aim'.)
  actionDownOn(action: ActionName, pad: boolean): boolean {
    for (const code of bindings[action]) if (code.startsWith('Pad') === pad && this.held.has(code)) return true;
    return false;
  }
  actionPressedOn(action: ActionName, pad: boolean): boolean {
    for (const code of bindings[action]) if (code.startsWith('Pad') === pad && this.pressed.has(code)) return true;
    return false;
  }

  // Movement intent, combining WASD and the left stick: x = right, y = forward.
  // Length is at most 1 (a half-pushed stick gives about half).
  moveAxis(): StickVector {
    let x = (this.actionDown('right') ? 1 : 0) - (this.actionDown('left') ? 1 : 0) + this.padMove.x;
    let y = (this.actionDown('forward') ? 1 : 0) - (this.actionDown('back') ? 1 : 0) + this.padMove.y;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    return { x, y };
  }

  // Called after every game tick so a press is only seen by one tick.
  endTick(): void {
    this.pressed.clear();
  }

  // Mouse movement accumulated since the last call (read once per rendered frame).
  consumeMouse(): { dx: number; dy: number } {
    const delta = { dx: this.mouseDX, dy: this.mouseDY };
    this.mouseDX = 0;
    this.mouseDY = 0;
    return delta;
  }

  clear(): void {
    this.held.clear();
    this.pressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }
}
