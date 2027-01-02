// A controller as the menus see it (core/menuNav.ts reads ACTIONS): the buttons pressed this tick, by their standard
// codes ('PadA', 'PadDown'...), each read through the actions bound to it in config/controls.ts. A press is consumed once.
//   padInput('PadDown', 'PadA')            two presses in the same tick
//   padInput({ held: ['PadDown'], move: { x: 0, y: -1 } })   buttons held down / sticks (for the repeat and stick tests)
import { bindings } from '../../src/config/controls.ts';
import type { ControlAction } from '../../src/config/controls.ts';
import type { InputDevice, StickVector } from '../../src/core/input.ts';
import type { MenuNavInput } from '../../src/core/menuNav.ts';

export interface PadInputOptions {
  device?: InputDevice;
  held?: Iterable<string>;
  move?: StickVector;
  look?: StickVector;
}

export interface PadInputHarness extends MenuNavInput {
  device: InputDevice;
  padMove: StickVector;
  padLook: StickVector;
  pressed: Set<string>;
  held: Set<string>;
  consumeAction(action: ControlAction): boolean;
  actionDown(action: ControlAction): boolean;
}

export function padInput(...buttons: string[]): PadInputHarness;
export function padInput(options: PadInputOptions, ...buttons: string[]): PadInputHarness;
export function padInput(...args: [PadInputOptions, ...string[]] | string[]): PadInputHarness {
  const first = args[0];
  const hasOptions = typeof first === 'object' && first !== null;
  const options: PadInputOptions = hasOptions ? first : {};
  const buttonCodes = (hasOptions ? args.slice(1) : args) as string[];
  const pressed = new Set<string>(buttonCodes);
  const held = new Set<string>(options.held ?? []);
  return {
    device: options.device ?? 'gamepad',
    padMove: options.move ?? { x: 0, y: 0 },
    padLook: options.look ?? { x: 0, y: 0 },
    pressed,
    held,
    consumeAction(action: ControlAction): boolean {
      let hit = false;
      for (const code of bindings[action] ?? []) if (pressed.delete(code)) hit = true;
      return hit;
    },
    actionDown: (action: ControlAction): boolean => (bindings[action] ?? []).some((code) => held.has(code)),
  };
}
