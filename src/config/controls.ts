// =============================================================================
// CONTROLS CONFIG
// What every button does (keyboard/mouse AND controller), how the controller
// sticks feel, and aim assist. Gameplay code asks for ACTIONS ("jump", "fire"),
// never raw keys, so rebinding is a matter of editing this file.
//
// Controller buttons use the browser's standard gamepad layout (Xbox names):
//   PadA PadB PadX PadY  PadLB PadRB  PadLT PadRT  PadBack PadStart  PadL3 PadR3
//   PadUp PadDown PadLeft PadRight
// PlayStation equivalents: A=Cross, B=Circle, X=Square, Y=Triangle, LB/RB=L1/R1, LT/RT=L2/R2.
// =============================================================================

export type ControlAction =
  | 'forward' | 'back' | 'left' | 'right'
  | 'jump' | 'crouch' | 'prone' | 'sprint'
  | 'fire' | 'aim' | 'reload' | 'interact'
  | 'switchWeapon' | 'weapon1' | 'weapon2'
  | 'melee' | 'lethal' | 'tactical' | 'inspect' | 'minimap' | 'pause'
  | 'menuUp' | 'menuDown' | 'menuLeft' | 'menuRight' | 'menuConfirm' | 'menuBack'
  | 'uiUp' | 'uiDown' | 'uiLeft' | 'uiRight' | 'uiConfirm' | 'uiBack'
  | 'uiTabPrev' | 'uiTabNext' | 'uiScrollUp' | 'uiScrollDown'
  | 'uiOption' | 'uiOption2' | 'uiStart';

export type ControlBindings = Record<ControlAction, string[]>;

export const bindings: ControlBindings = {
  forward: ['KeyW'], // (the left stick also moves; see gamepad below)
  back: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  jump: ['Space', 'PadA'],
  crouch: ['KeyC', 'PadB'], // hold to crouch; tap while sprinting to slide
  prone: ['ControlLeft', 'ControlRight', 'PadLB'], // toggle prone; jump rises without jumping
  sprint: ['ShiftLeft', 'ShiftRight', 'PadSprint'], // PadSprint = left stick click, latched (COD-style)
  fire: ['Mouse0', 'PadRT'],
  aim: ['Mouse2', 'PadLT'],
  reload: ['KeyR', 'PadX'],
  interact: ['KeyF', 'PadX'], // hold to buy (doors, wall buys). On X: tap = reload, hold = buy (COD)
  switchWeapon: ['WheelUp', 'WheelDown', 'PadY'], // swap to the other weapon slot
  weapon1: ['Digit1'], // straight to slot 1 / slot 2
  weapon2: ['Digit2'],
  melee: ['KeyV', 'PadR3'], // (RB throws a Lethal now, COD's own layout: the box cutter is on R3)
  lethal: ['KeyG', 'PadRB'], // throw what's in the Lethal pocket (Kiosk Kevin's Soda Bomb...: game/equipment.js)
  tactical: ['Mouse1', 'PadRight'], // throw what's in the Tactical pocket (Mouse1 = middle click; D-pad right is menuRight in a menu)
  inspect: ['KeyI', 'PadDown'],
  minimap: ['Tab', 'PadBack'], // tap: the corner map on/off; hold: the whole mall directory (ui/minimap.js)
  pause: ['PadStart'],
  // Build-A-Blaster's order form (the player stands still while it is open, so these can share keys with moving and buying).
  menuUp: ['KeyW', 'ArrowUp', 'WheelUp', 'PadUp'],
  menuDown: ['KeyS', 'ArrowDown', 'WheelDown', 'PadDown'],
  menuLeft: ['KeyA', 'ArrowLeft', 'PadLeft'],
  menuRight: ['KeyD', 'ArrowRight', 'PadRight'],
  menuConfirm: ['KeyF', 'Enter', 'PadA'],
  menuBack: ['KeyQ', 'Backspace', 'PadB'],
  // The menus around a run (title, pause, results, Settings, Controls, the locker, the Survival Guide...: ui/, through
  // core/menuNav.js). CONTROLLER ONLY on purpose: on a keyboard those screens are plain web pages (the browser's own focus,
  // Tab, Enter and Esc), so a key bound here would press a button twice.
  uiUp: ['PadUp'], // D-pad (the left stick moves too: core/menuNav.js)
  uiDown: ['PadDown'],
  uiLeft: ['PadLeft'],
  uiRight: ['PadRight'],
  uiConfirm: ['PadA'],
  uiBack: ['PadB'],
  uiTabPrev: ['PadLB'], // previous / next tab (Settings, Controls), section (Survival Guide), gun (locker), group (Challenges)
  uiTabNext: ['PadRB'],
  uiScrollUp: ['PadLT'], // hold to scroll a long page (the right stick scrolls too)
  uiScrollDown: ['PadRT'],
  uiOption: ['PadY'], // a screen's extra button: Settings on the title and pause screens, Diagram / List in Controls
  uiOption2: ['PadX'], // a second one: Controls on the title and pause screens
  uiStart: ['PadStart'], // Play / Continue on the title, Resume on the pause screen, closes Settings and Controls
};

// Menu navigation feel (core/menuNav.js), shared by every menu on a controller, in a run (order form, fitting room) or not.
export interface MenuNavConfig {
  stickOn: number;
  stickOff: number;
  repeatDelay: number;
  repeatEvery: number;
  scrollPixelsPerSecond: number;
  sliderSteps: number;
}

export const menuNav: MenuNavConfig = {
  stickOn: 0.6, // left stick deflection that counts as a push...
  stickOff: 0.3, // ...and how far it must come back before the next push counts
  repeatDelay: 0.4, // seconds a held D-pad direction or stick waits before it repeats...
  repeatEvery: 0.11, // ...then one step per this many seconds
  scrollPixelsPerSecond: 1100, // a long page (the receipt, the Survival Guide, the notices) at full right stick or a held trigger
  sliderSteps: 20, // a Settings slider moves 1/20 of its range per step (or its own step, if bigger)
};

export type MenuHintEntry = [string, string];

export interface MenuHintConfig {
  keyboard?: string;
  pad: MenuHintEntry[];
}

// The hint line under each menu (data-hint="<id>", filled by ui/glyphs.js for the device used last).
// `pad`: [label key in buttonLabels, what it does]; an entry whose key has no label on the device is left out.
// `keyboard`: the line shown with the keyboard and mouse; without one, the pad line (Xbox names) after "Controller:".
export interface MenuHintsConfig {
  title: MenuHintConfig;
  runMode: MenuHintConfig;
  pause: MenuHintConfig;
  results: MenuHintConfig;
  help: MenuHintConfig;
  stats: MenuHintConfig;
  settings: MenuHintConfig;
  controls: MenuHintConfig;
  notices: MenuHintConfig;
  guide: MenuHintConfig;
  locker: MenuHintConfig;
  challenges: MenuHintConfig;
}

export const menuHints: MenuHintsConfig = {
  title: { pad: [['uiMove', 'move'], ['uiConfirm', 'select'], ['uiStart', 'play'], ['uiOption', 'settings'], ['uiOption2', 'controls']] },
  runMode: { pad: [['uiMove', 'move'], ['uiConfirm', 'select'], ['uiBack', 'back']] },
  pause: { pad: [['uiMove', 'move'], ['uiConfirm', 'select'], ['uiBack', 'resume'], ['uiOption', 'settings'], ['uiOption2', 'controls']] },
  results: { pad: [['uiMove', 'move'], ['uiConfirm', 'select'], ['uiScroll', 'read the receipt']] },
  help: { pad: [['uiConfirm', 'back'], ['uiBack', 'back'], ['uiScroll', 'scroll']] },
  stats: { pad: [['uiMove', 'move'], ['uiConfirm', 'select'], ['uiBack', 'back'], ['uiScroll', 'scroll']] },
  settings: { pad: [['uiMove', 'move and change'], ['uiConfirm', 'toggle'], ['uiTabs', 'tabs'], ['uiBack', 'back']] },
  controls: { pad: [['uiTabs', 'switch device'], ['uiOption', 'diagram or list'], ['uiScroll', 'scroll'], ['uiBack', 'back']] },
  notices: { pad: [['uiScroll', 'scroll'], ['uiBack', 'back']] },
  guide: { keyboard: 'Arrow keys to turn pages · Escape to close',
    pad: [['uiMove', 'turn pages'], ['uiTabs', 'sections'], ['uiScroll', 'scroll the page'], ['uiBack', 'close']] },
  locker: { keyboard: 'Arrow keys to browse · Enter to equip · Escape to return',
    pad: [['uiMove', 'browse'], ['uiTabs', 'guns'], ['uiConfirm', 'equip'], ['uiBack', 'return']] },
  challenges: { keyboard: 'Arrow keys to browse · Enter to pin · Escape to return',
    pad: [['uiMove', 'browse'], ['uiTabs', 'groups'], ['uiConfirm', 'pin'], ['uiBack', 'return']] },
};

export interface ControlsHelpEntry {
  keys: string;
  text: string;
  short?: string;
  anchors?: string[];
}

export interface ControlsHelpConfig {
  keyboard: ControlsHelpEntry[];
  gamepad: ControlsHelpEntry[];
  gamepadMenus: ControlsHelpEntry[];
}

// What the Controls screen shows. Each entry: keys + text (list view), short label + anchors (diagram view).
// `anchors` = ids of the parts of the drawing it points at (see ui/controlsDiagram.js); the first gets a solid
// line, the rest dashed. Update this when bindings change.
export const controlsHelp: ControlsHelpConfig = {
  keyboard: [
    { keys: 'WASD', text: 'Move', short: 'Move', anchors: ['A', 'W', 'S', 'D'] },
    { keys: 'Mouse', text: 'Look', short: 'Look', anchors: ['mouse'] },
    { keys: 'Space', text: 'Jump / vault', short: 'Jump / vault', anchors: ['Space'] },
    { keys: 'Shift', text: 'Sprint', short: 'Sprint', anchors: ['Shift'] },
    { keys: 'C', text: 'Crouch (hold) / slide (tap while sprinting)', short: 'Crouch / slide', anchors: ['C'] },
    { keys: 'Ctrl', text: 'Toggle prone; Space gets up, C rises to crouch', short: 'Prone (toggle)', anchors: ['Ctrl'] },
    { keys: 'Click', text: 'Shoot', short: 'Shoot', anchors: ['lmb'] },
    { keys: 'Right click', text: 'Aim down sights', short: 'Aim', anchors: ['rmb'] },
    { keys: 'R', text: 'Reload', short: 'Reload', anchors: ['R'] },
    { keys: 'F', text: 'Buy (hold)', short: 'Buy (hold)', anchors: ['F'] },
    { keys: '1  2', text: 'Switch weapon', short: 'Switch weapon', anchors: ['1', '2'] },
    { keys: 'Wheel', text: 'Switch weapon', short: 'Switch weapon', anchors: ['wheel'] },
    { keys: 'V', text: 'Box cutter', short: 'Box cutter', anchors: ['V'] },
    { keys: 'G', text: 'Throw Lethal (Soda Bomb...)', short: 'Throw Lethal', anchors: ['G'] },
    { keys: 'Middle click', text: 'Throw Tactical', short: 'Throw Tactical', anchors: ['mmb'] },
    { keys: 'I', text: 'Inspect weapon / clock in (hold between rounds)', short: 'Inspect / clock in', anchors: ['I'] },
    { keys: 'Tab', text: 'Map: tap for the corner map, hold for the directory', short: 'Map (tap / hold)', anchors: ['Tab'] },
    { keys: 'Esc', text: 'Pause', short: 'Pause', anchors: ['Esc'] },
  ],
  gamepad: [
    { keys: 'Left stick', text: 'Move (click to sprint)', short: 'Move / sprint (click)', anchors: ['ls'] },
    { keys: 'Right stick', text: 'Look', short: 'Look', anchors: ['rs'] },
    { keys: 'A', text: 'Jump / vault', short: 'Jump / vault', anchors: ['a'] },
    { keys: 'B', text: 'Crouch / slide', short: 'Crouch / slide', anchors: ['b'] },
    { keys: 'LB / L1', text: 'Toggle prone; A gets up, B rises to crouch', short: 'Prone (toggle)', anchors: ['lb'] },
    { keys: 'RT', text: 'Shoot', short: 'Shoot', anchors: ['rt'] },
    { keys: 'LT', text: 'Aim down sights', short: 'Aim', anchors: ['lt'] },
    { keys: 'X', text: 'Reload (hold near a shop item to buy)', short: 'Reload / buy (hold)', anchors: ['x'] },
    { keys: 'Y', text: 'Switch weapon', short: 'Switch weapon', anchors: ['y'] },
    { keys: 'R3', text: 'Box cutter (click the right stick)', short: 'Box cutter (R3)', anchors: ['r3'] },
    { keys: 'RB / R1', text: 'Throw Lethal (Soda Bomb...)', short: 'Throw Lethal', anchors: ['rb'] },
    { keys: 'D-pad right', text: 'Throw Tactical', short: 'Throw Tactical', anchors: ['dright'] },
    { keys: 'Back / View', text: 'Map: tap for the corner map, hold for the directory', short: 'Map (tap / hold)', anchors: ['back'] },
    { keys: 'Start', text: 'Pause', short: 'Pause', anchors: ['start'] },
  ],
  // In every menu on a controller (shown under the Controller tab: ui/controlsMenu.js). The ui* and menu* actions above.
  gamepadMenus: [
    { keys: 'D-pad / left stick', text: 'Move (hold to keep going); left / right change a setting' },
    { keys: 'A', text: 'Select' },
    { keys: 'B', text: 'Back' },
    { keys: 'LB / RB', text: 'Tabs, sections, guns' },
    { keys: 'Right stick / LT RT', text: 'Scroll a long page' },
    { keys: 'Start', text: 'Play, resume, close' },
  ],
};

export type ControlDevice = 'keyboard' | 'xbox' | 'playstation';

export interface ButtonLabelSet {
  reload: string;
  melee: string;
  lethal: string;
  tactical: string;
  confirm: string;
  interact: string;
  inspect: string;
  jump: string;
  menuConfirm: string;
  menuBack: string;
  menuMove: string;
  menuSwitch: string;
  crouch: string;
  prone: string;
  weapon1?: string;
  weapon2?: string;
  switchWeapon?: string;
  uiMove?: string;
  uiConfirm?: string;
  uiBack?: string;
  uiTabs?: string;
  uiScroll?: string;
  uiOption?: string;
  uiOption2?: string;
  uiStart?: string;
}

export type ButtonLabelsConfig = Record<ControlDevice, ButtonLabelSet>;

// Button names shown in on-screen prompts, per device (ui/glyphs.js picks the device used last).
// ui*: the menu hint lines (menuHints above); the keyboard has none of them (its menus are plain web pages).
export const buttonLabels: ButtonLabelsConfig = {
  keyboard: { reload: 'R', melee: 'V', lethal: 'G', tactical: 'MMB', confirm: 'Click', interact: 'F', inspect: 'I', jump: 'Space', menuConfirm: 'F', menuBack: 'Q', menuMove: 'W/S', menuSwitch: 'A/D', weapon1: '1', weapon2: '2', crouch: 'C', prone: 'Ctrl' },
  xbox: { reload: 'X', melee: 'R3', lethal: 'RB', tactical: '▶', confirm: 'A', interact: 'X', inspect: '▼', jump: 'A', menuConfirm: 'A', menuBack: 'B', menuMove: 'D-pad', menuSwitch: '◀ ▶', switchWeapon: 'Y', crouch: 'B', prone: 'LB',
    uiMove: 'D-pad', uiConfirm: 'A', uiBack: 'B', uiTabs: 'LB/RB', uiScroll: 'Right stick', uiOption: 'Y', uiOption2: 'X', uiStart: 'Start' },
  playstation: { reload: '□', melee: 'R3', lethal: 'R1', tactical: '▶', confirm: '✕', interact: '□', inspect: '▼', jump: '✕', menuConfirm: '✕', menuBack: '○', menuMove: 'D-pad', menuSwitch: '◀ ▶', switchWeapon: '△', crouch: '○', prone: 'L1',
    uiMove: 'D-pad', uiConfirm: '✕', uiBack: '○', uiTabs: 'L1/R1', uiScroll: 'Right stick', uiOption: '△', uiOption2: '□', uiStart: 'Options' },
};

export interface GamepadRampConfig {
  threshold: number;
  delaySeconds: number;
  rampSeconds: number;
  extra: number;
}

export interface GamepadConfig {
  moveDeadzone: number;
  lookDeadzone: number;
  outerDeadzone: number;
  yawDegreesPerSecond: number;
  pitchDegreesPerSecond: number;
  lookCurve: number;
  invertY: boolean;
  ramp: GamepadRampConfig;
  triggerThreshold: number;
  sprintReleaseForward: number;
}

export const gamepad: GamepadConfig = {
  // Deadzones (0..1 of stick travel). Inside the inner one the stick counts as centered;
  // past the outer one it counts as fully pushed (worn sticks rarely reach 1.0).
  moveDeadzone: 0.15,
  lookDeadzone: 0.12,
  outerDeadzone: 0.95,

  // Look speed at full stick deflection (before ADS zoom scaling).
  yawDegreesPerSecond: 200,
  pitchDegreesPerSecond: 140,
  // Response curve: 1 = linear; higher = finer control near the center, fast at the edge.
  lookCurve: 2,
  invertY: false,

  // Turn ramp (COD-style): holding the stick fully sideways speeds turning up after a moment,
  // so you can whip around without making small aim adjustments twitchy.
  ramp: {
    threshold: 0.9, // stick deflection that counts as "fully pushed"
    delaySeconds: 0.15, // how long before the ramp kicks in
    rampSeconds: 0.3, // time to reach full extra speed
    extra: 0.8, // up to 80% faster turning
  },

  triggerThreshold: 0.3, // how far a trigger must be pulled to count as pressed
  // Click-to-sprint: left stick click latches sprint; it ends when the stick drops below this
  // much forward, or you aim or crouch.
  sprintReleaseForward: 0.3,
};

// Aim assist. Controller only: never applies to mouse aiming.
// Compared to modern COD (Cold War / BO6): similar slowdown, roughly half the rotational
// assist, and a milder ADS snap with a cooldown so it can't be spammed.
export interface AimAssistConfig {
  strength: number;
  maxRange: number;
  fullRange: number;
  assistRadius: number;
  coreRadius: number;
  minConeDegrees: number;
  maxConeDegrees: number;
  chestHeightFraction: number;
  slowdownHip: number;
  slowdownAds: number;
  rotationalHip: number;
  rotationalAds: number;
  rotationalPitchScale: number;
  stickActiveThreshold: number;
  rotationalEdgeFade: number;
  snapDegrees: number;
  snapFraction: number;
  snapCooldownSeconds: number;
}

export const aimAssist: AimAssistConfig = {
  strength: 1, // master dial: 0 = off, 1 = default, 1.5 = strong

  // Which zombies count: within range, visible (no walls), and near the crosshair.
  maxRange: 25, // meters: no assist beyond this
  fullRange: 12, // meters: full strength up to here, fading out to maxRange
  assistRadius: 0.9, // meters around a zombie's chest where assist starts...
  coreRadius: 0.35, // ...and where it's at full strength (roughly the body)
  minConeDegrees: 2, // the assist zone never gets smaller than this (far away)...
  maxConeDegrees: 14, // ...or bigger than this (up close)
  chestHeightFraction: 0.75, // aim point: 75% up the body (chest), so headshots stay a skill

  // 1) Slowdown: look speed multiplier when right on a zombie (eases back to 1 off it).
  slowdownHip: 0.6,
  slowdownAds: 0.5,

  // 2) Rotational assist: how much of a zombie's movement across your view your aim follows.
  //    Only while you're using a stick (never moves a still aim).
  rotationalHip: 0.15,
  rotationalAds: 0.25,
  rotationalPitchScale: 0.5, // weaker vertically
  stickActiveThreshold: 0.1, // stick input (after the deadzone) needed for rotational assist to act
  rotationalEdgeFade: 0.3, // full strength except the outer 30% of the assist zone, where it fades out

  // 3) ADS snap: pressing aim near a zombie nudges you part of the way to its chest.
  snapDegrees: 5, // only if the zombie is within this angle of the crosshair
  snapFraction: 0.4, // move 40% of the way (not a full lock)
  snapCooldownSeconds: 0.6, // stops aim-tap spam
};
