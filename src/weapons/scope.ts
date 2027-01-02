// =============================================================================
// SCOPE: a real telescopic sight for a gun with `scope` in config/weapons.ts (the Stargazer 3000).
// Three small pieces, each pure or nearly so, so they run headless and are tested alone (tests/scope.test.js):
//
//   scopeOverlay(scope, aimAmount)   0..1: how far the eyepiece fills the view. 0 below scope.overlayFrom, 1 when fully
//                                    aimed. main.js draws the eyepiece at this opacity (ui/hud.js setScope) and stops
//                                    drawing the gun model once it is 1 (you are looking THROUGH the gun).
//   scopeSwayOffset(scope, t, aim, crouched)   the view's drift at time t, in radians { yaw, pitch }: a slow figure
//                                    eight, scaled by how far you are aimed (none at the hip), smaller while crouched.
//   createScopeSway()                turns that offset into per-tick CHANGES for player.yaw / pitch (playerGun.ts), so the
//                                    crosshair really drifts (shots go where you look) and the player corrects it. Only the
//                                    change is applied, so dropping the scope gives back exactly what the sway took: no drift
//                                    is ever left behind.
//
// Firing keeps you in the scope: the bolt is worked without lowering the sights (weapons/aim.ts onShot leaves ADS alone).
// =============================================================================

const DEG_TO_RAD = Math.PI / 180;

export interface ScopeSwayConfig {
  degrees: number;
  periodSeconds: number;
  pitchShare: number;
  crouchMultiplier: number;
}

export interface ScopeConfig {
  overlayFrom?: number;
  sway?: ScopeSwayConfig;
  look?: Record<string, unknown>;
}

export type ScopeInput = ScopeConfig | { look?: Record<string, unknown>; [key: string]: unknown } | null | undefined;

export interface ScopeSwayOffset {
  yaw: number;
  pitch: number;
}

export interface ScopeSwayController {
  update(dt: number, scope: ScopeInput, aimAmount: number, crouched?: boolean): ScopeSwayOffset;
  readonly offset: ScopeSwayOffset;
  reset(): void;
}

function readOverlayFrom(scope: ScopeInput): number {
  if (!scope || !('overlayFrom' in scope)) return 0;
  return typeof scope.overlayFrom === 'number' ? scope.overlayFrom : 0;
}

function readSway(scope: ScopeInput): ScopeSwayConfig | undefined {
  if (!scope || !('sway' in scope)) return undefined;
  const sway = scope.sway;
  if (!sway || typeof sway !== 'object') return undefined;
  const s = sway as Partial<ScopeSwayConfig>;
  if (typeof s.degrees !== 'number' || typeof s.periodSeconds !== 'number' || typeof s.pitchShare !== 'number' || typeof s.crouchMultiplier !== 'number') {
    return undefined;
  }
  return s as ScopeSwayConfig;
}

/** 0..1: how much of the view the eyepiece covers at this ADS amount. A gun without a scope never shows one. */
export function scopeOverlay(scope: ScopeInput, aimAmount: number): number {
  if (!scope) return 0;
  const from = readOverlayFrom(scope);
  if (aimAmount <= from) return 0;
  if (aimAmount >= 1) return 1;
  return (aimAmount - from) / (1 - from);
}

/** The sway at time `t` (s): a figure eight, `sway.degrees` wide each way, scaled by aimAmount (0 at the hip). */
export function scopeSwayOffset(scope: ScopeInput, t: number, aimAmount: number, crouched = false): ScopeSwayOffset {
  const sway = readSway(scope);
  if (!sway || aimAmount <= 0) return { yaw: 0, pitch: 0 };
  const size = sway.degrees * DEG_TO_RAD * aimAmount * (crouched ? sway.crouchMultiplier : 1);
  const phase = (2 * Math.PI * t) / sway.periodSeconds;
  return { yaw: size * Math.sin(phase), pitch: size * sway.pitchShare * Math.sin(2 * phase) };
}

/**
 * Per-tick sway changes. update(dt, scope, aimAmount, crouched) -> { yaw, pitch }: what to ADD to the view this tick.
 * The clock only runs while there is sway, so every aim starts from the middle of the eight.
 */
export function createScopeSway(): ScopeSwayController {
  let time = 0;
  let applied: ScopeSwayOffset = { yaw: 0, pitch: 0 }; // the offset already added to the view
  const change: ScopeSwayOffset = { yaw: 0, pitch: 0 };
  return {
    update(dt: number, scope: ScopeInput, aimAmount: number, crouched = false): ScopeSwayOffset {
      if (readSway(scope) && aimAmount > 0) time += dt;
      else time = 0;
      const next = scopeSwayOffset(scope, time, aimAmount, crouched);
      change.yaw = next.yaw - applied.yaw;
      change.pitch = next.pitch - applied.pitch;
      applied = next;
      return change;
    },
    /** The offset the view carries right now (radians). */
    get offset(): ScopeSwayOffset {
      return applied;
    },
    /** New run (or a gun swap that already reset the view): forget the offset without handing it back. */
    reset(): void {
      time = 0;
      applied = { yaw: 0, pitch: 0 };
    },
  };
}
