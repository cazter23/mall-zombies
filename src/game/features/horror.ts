// =============================================================================
// THE HORROR LAYER (map feature kind 'horror'): the mall falls apart as the rounds climb. Visual only: it never touches
// zombies, points or collision. From config/look.js `horror`, reading the map's hooks (map.horror):
//   round mood    past fromRound the whole mall darkens a little every round (state.exposure, read by zone lighting)
//   neon failure  a growing share of the flickering neon letters and tubes dies for good (slogans lose letters), and every
//                 tube, steady ones too, loses some brightness (brownout)
//   the sun sets  golden hour at the start of a run to a purple night by look.dusk.toRound (state.dusk; map.horror.setDusk)
//   late hours    the view drifts towards the `lateHours` grade (state.decay 0..1, read by zone lighting): greyer, harder,
//                 the screen edges closing in, on top of each area's own grade
//   dying lamps   one more lamp flickers out every few rounds, for the rest of the run
//   power cuts    now and then the area you're in loses power for a few seconds: its lamps and neon go dark and zone
//                 lighting drops it to emergency red (state.cut), then the power stutters back
//   ceiling panels the lit light panels follow their area's lamps (dying, dead, cut), so a dark room has dark panels
// Listens to 'roundStart'; Play again (reset) puts every light back. Comfort > Horror lighting (look.runtime.horror) off
// = none of it. Random choices are seeded per run (feature.seed), so tests can follow them.
//
// map.horror = { state: { exposure, decay, dusk, cut }, setDusk(t), lamps: [PointLight], panels: [Mesh] (lit ceiling panels),
//               neons: { name: neon builder }, areas: [{ id, grades: [zone lighting grade ids], neons: [names] }] }
//               (a lamp's or panel's area = the grade where it hangs; each area's panels get their own material, flagged
//               userData.animated so static batching keeps it, and its glow follows the mean level of the area's lamps)
// =============================================================================

import * as THREE from 'three';
import { bossComfort } from '../../config/bosses.ts';
import { look } from '../../config/look.ts';
import { powerUps } from '../../config/powerUps.ts';
import { gradeZoneAt } from '../../fx/zoneGrading.js';
import { seededRandom } from '../../world/textures.js';
import { buildRetailUnease } from './retailUnease.ts';
import type { EventBus } from '../events.ts';
import type { RetailUneasePlayer } from './retailUnease.ts';

interface EmissivePanelMaterial extends THREE.Material {
  emissive: THREE.Color;
  emissiveIntensity: number;
}

interface HorrorGradeZone {
  grade: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
}

interface HorrorState {
  exposure: number;
  decay: number;
  dusk: number;
  cut: { grades: string[]; level: number; area: string } | null;
}

interface HorrorNeon {
  setFailures(share: number): void;
  setBrownout?(share: number): void;
  setPower(level: number): void;
}

interface HorrorAreaConfig {
  id: string;
  grades: string[];
  neons: string[];
}

interface HorrorHooks {
  state: HorrorState;
  setDusk?(t: number): void;
  lamps: readonly THREE.PointLight[];
  panels?: readonly THREE.Mesh[];
  neons: Record<string, HorrorNeon | undefined>;
  areas: readonly HorrorAreaConfig[];
}

interface HorrorFeature {
  kind?: string;
  name?: string;
  seed?: number;
}

interface HorrorMap {
  group?: THREE.Object3D | null;
  zones: Record<string, { open?: boolean } | undefined>;
  gradeZones?: readonly HorrorGradeZone[];
  horror?: HorrorHooks;
}

interface HorrorContext {
  map: HorrorMap;
  events: EventBus;
  rounds: { readonly inBreak: boolean };
  player: RetailUneasePlayer;
}

interface HorrorAreaRuntime {
  id: string;
  grades: string[];
  neons: HorrorNeon[];
}

interface HorrorLamp {
  light: THREE.PointLight;
  area: HorrorAreaRuntime | null;
  base: number;
  dead: boolean;
  dying: number;
  hold: number;
  on: boolean;
}

interface PanelEntry {
  material: EmissivePanelMaterial;
  base: number;
}

interface CutState {
  area: HorrorAreaRuntime;
  timeLeft: number;
  level: number;
  hold: number;
}

interface ClearanceFlicker {
  area: HorrorAreaRuntime;
  timeLeft: number;
  hold: number;
  on: boolean;
}

export interface HorrorController {
  readonly state: {
    round: number;
    cut: { area: string; timeLeft: number } | null;
    pendingCut: number | null;
    deadLamps: number;
  };
  update(dt: number): void;
  reset(): void;
  forceCut(): void;
}

export type HorrorInstance = HorrorController | Record<string, never>;

const isEmissivePanelMaterial = (material: THREE.Material | null | undefined): material is EmissivePanelMaterial =>
  !!material && !Array.isArray(material) && 'emissive' in material && Boolean(material.emissive);

const between = (rand: () => number, [a, b]: readonly number[]): number => a + (b - a) * rand();
// Flicker holds each on/off state at least this long: under 3 flashes a second (photosensitivity guidance).
const HOLD = [0.18, 0.4] as const;

export function buildHorror(feature: HorrorFeature, { map, events, rounds, player }: HorrorContext): HorrorInstance {
  const hooks = map.horror;
  if (!hooks) return {};
  const cfg = look.horror;
  const unease = buildRetailUnease({ map, player, rounds });
  const { state } = hooks;
  const horrorHooks: HorrorHooks = hooks;
  const areas: HorrorAreaRuntime[] = hooks.areas.map((a) => ({ id: a.id, grades: a.grades, neons: a.neons.map((name) => hooks.neons[name]).filter((neon): neon is HorrorNeon => Boolean(neon)) }));
  const areaAt = (position: { x: number; y: number; z: number }): HorrorAreaRuntime | null => {
    const id: string = gradeZoneAt(map.gradeZones ?? [], position) ?? look.grading.fallback;
    return areas.find((a) => a.grades.includes(id)) ?? null;
  };
  const lamps: HorrorLamp[] = hooks.lamps.map((light) => ({ light, area: areaAt(light.position), base: light.intensity, dead: false, dying: 0, hold: 0, on: true }));
  const neons = areas.flatMap((a) => a.neons);
  // Lit ceiling panels, per area: one material per area and original material (cloned once, before static batching).
  const panelSets = new Map<HorrorAreaRuntime, PanelEntry[]>(); // area -> [{ material, base }]
  const panelMaterials = new Map<string, PanelEntry>(); // `${area id}|${material uuid}` -> entry
  for (const mesh of hooks.panels ?? []) {
    const area = areaAt(mesh.getWorldPosition(mesh.position.clone()));
    const source = Array.isArray(mesh.material) ? null : mesh.material;
    if (!area || !isEmissivePanelMaterial(source)) continue;
    const key = `${area.id}|${source.uuid}`;
    if (!panelMaterials.has(key)) {
      const material = source.clone() as EmissivePanelMaterial;
      material.userData.animated = true;
      const entry = { material, base: material.emissiveIntensity };
      panelMaterials.set(key, entry);
      if (!panelSets.has(area)) panelSets.set(area, []);
      panelSets.get(area)?.push(entry);
    }
    const panel = panelMaterials.get(key);
    if (panel) mesh.material = panel.material;
  }

  let runs = 0;
  let rand = seededRandom(feature.seed ?? 1);
  let deathOrder: HorrorLamp[] = [];
  let round = 0;
  let pendingCut: number | null = null; // seconds until this round's power cut
  let cut: CutState | null = null; // { area, timeLeft, stutter }
  let clearanceFlicker: ClearanceFlicker | null = null; // { area, timeLeft, hold, on }
  const flickerRand = seededRandom((feature.seed ?? 1) + 4099);
  let enabled = look.runtime.horror !== false;

  const shuffle = <T,>(list: readonly T[]): T[] => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const past = (): number => Math.max(0, round - cfg.fromRound + 1); // rounds into the horror (1 at fromRound)
  const lampOn = (l: HorrorLamp): boolean => !l.dead && !(cut && cut.area === l.area && cut.level > 0);

  function setLamp(l: HorrorLamp, level: number): void {
    l.light.intensity = l.base * level;
  }

  // Each area's panels glow at the mean level of its lamps (0 = all dark); an area without lamps only goes dark in a cut.
  function syncPanels(): void {
    for (const [area, entries] of panelSets) {
      const mine = lamps.filter((l) => l.area === area);
      let level = mine.length ? mine.reduce((sum, l) => sum + (l.base > 0 ? l.light.intensity / l.base : 1), 0) / mine.length : 1;
      if (cut && cut.area === area && cut.level > 0) level = 0;
      const glow = cfg.panels.dark + (1 - cfg.panels.dark) * Math.min(1, Math.max(0, level));
      for (const e of entries) e.material.emissiveIntensity = e.base * glow;
    }
  }

  function endCut(): void {
    const active = cut;
    if (!active) return;
    for (const n of active.area.neons) n.setPower(1);
    for (const l of lamps) if (l.area === active.area && !l.dead && l.dying <= 0) setLamp(l, 1);
    cut = null;
    state.cut = null;
  }

  function endClearanceFlicker(): void {
    const active = clearanceFlicker;
    if (!active) return;
    const { area } = active;
    clearanceFlicker = null;
    if (!cut || cut.area !== area) {
      for (const n of area.neons) n.setPower(1);
      for (const l of lamps) if (l.area === area && !l.dead && l.dying <= 0) setLamp(l, 1);
    }
  }

  // Everything that follows from the round number (called on each new round and when the setting flips).
  function apply(): void {
    if (!enabled) {
      restore();
      return;
    }
    const steps = past();
    state.exposure = 1 - Math.min(cfg.darkness.max, steps * cfg.darkness.perRound);
    const failure = Math.min(cfg.neonFailure.max, steps * cfg.neonFailure.perRound);
    const brownout = Math.min(cfg.neonBrownout.max, steps * cfg.neonBrownout.perRound);
    for (const n of neons) {
      n.setFailures(failure);
      n.setBrownout?.(brownout);
    }
    state.decay = Math.min(cfg.decay.max, steps * cfg.decay.perRound);
    const D = look.dusk; // the sun goes down from the start of the run (not just past fromRound)
    state.dusk = Math.min(1, Math.max(0, (round - D.fromRound) / (D.toRound - D.fromRound)));
    horrorHooks.setDusk?.(state.dusk);
    const deadTarget = steps > 0
      ? Math.min(Math.floor(lamps.length * cfg.lampDeaths.maxShare), 1 + Math.floor((steps - 1) / cfg.lampDeaths.everyRounds))
      : 0;
    deathOrder.slice(0, deadTarget).forEach((l) => {
      if (!l.dead && l.dying <= 0) l.dying = cfg.lampDeaths.flickerSeconds;
    });
  }

  function restore(): void {
    endCut();
    endClearanceFlicker();
    pendingCut = null;
    state.exposure = 1;
    state.decay = 0;
    state.dusk = 0;
    horrorHooks.setDusk?.(0);
    for (const n of neons) {
      n.setFailures(0);
      n.setBrownout?.(0);
      n.setPower(1);
    }
    for (const l of lamps) {
      l.dead = false;
      l.dying = 0;
      setLamp(l, 1);
    }
    syncPanels();
  }

  function startCut(): void {
    const area = areaAt(player.position);
    if (!area) return;
    const seconds = between(rand, cfg.powerCuts.seconds);
    cut = { area, timeLeft: seconds, level: 1, hold: 0 };
    for (const n of area.neons) n.setPower(0);
    for (const l of lamps) if (l.area === area) setLamp(l, 0);
    state.cut = { grades: area.grades, level: 1, area: area.id };
  }

  events.on('roundStart', ({ round: n }) => {
    round = n;
    apply();
    pendingCut = enabled && n >= cfg.powerCuts.fromRound && rand() < cfg.powerCuts.chance ? between(rand, cfg.powerCuts.delay) : null;
  });

  // A loaded save (game/saveGame.ts) starts mid-run without a 'roundStart': darken to the saved round (no power cut pending).
  events.on('runLoaded', ({ round: n }) => {
    round = n;
    apply();
    pendingCut = null;
  });

  events.on('clearanceDetonated', ({ position }) => {
    if (!enabled || bossComfort.dimPhoneFlash) return;
    const area = areaAt(position) ?? areaAt(player.position);
    if (!area || (cut && cut.area === area)) return;
    clearanceFlicker = { area, timeLeft: powerUps.visual.clearanceFlicker.seconds, hold: 0, on: false };
  });

  function newRun(): void {
    unease.reset();
    restore();
    runs += 1;
    rand = seededRandom((feature.seed ?? 1) + runs * 7919);
    deathOrder = shuffle(lamps);
    round = 0;
  }
  newRun();

  return {
    get state() {
      return { round, cut: cut && { area: cut.area.id, timeLeft: cut.timeLeft }, pendingCut, deadLamps: lamps.filter((l) => l.dead).length };
    },
    update(dt) {
      unease.update(dt);
      const want = look.runtime.horror !== false;
      if (want !== enabled) {
        enabled = want;
        apply();
      }
      if (!enabled) return;
      syncPanels(); // (last frame's lamp levels: one tick behind is invisible)
      // Lamps on their way out: a few seconds of stutter, then dark for the rest of the run.
      for (const l of lamps) {
        if (l.dying <= 0) continue;
        l.dying -= dt;
        if (l.dying <= 0) {
          l.dead = true;
          l.on = false;
          setLamp(l, 0);
        } else if (lampOn(l)) {
          l.hold -= dt;
          if (l.hold <= 0) {
            l.on = !l.on;
            l.hold = between(rand, HOLD);
            setLamp(l, l.on ? 1 : 0.08);
          }
        }
      }
      // The power cut: counts down while the round is on, then dark, then a stutter back.
      if (pendingCut !== null && !rounds.inBreak) {
        pendingCut -= dt;
        if (pendingCut <= 0) {
          pendingCut = null;
          startCut();
        }
      }
      if (cut) {
        const active = cut;
        active.timeLeft -= dt;
        const stutter = cfg.powerCuts.stutterSeconds;
        if (active.timeLeft <= 0) endCut();
        else if (active.timeLeft < stutter && (active.hold -= dt) <= 0) {
          active.hold = between(rand, HOLD);
          const on = active.level > 0; // (flip: dark -> power back -> dark...)
          active.level = on ? 0 : 1;
          if (state.cut) state.cut.level = active.level;
          for (const n of active.area.neons) n.setPower(on ? 1 : 0);
          for (const l of lamps) if (l.area === active.area && !l.dead && l.dying <= 0) setLamp(l, on ? 1 : 0);
        }
      }
      if (clearanceFlicker) {
        const flickerState = clearanceFlicker;
        flickerState.timeLeft -= dt;
        if (flickerState.timeLeft <= 0 || (cut && cut.area === flickerState.area)) {
          endClearanceFlicker();
        } else if ((flickerState.hold -= dt) <= 0) {
          flickerState.hold = between(flickerRand, HOLD);
          flickerState.on = !flickerState.on;
          const flicker = powerUps.visual.clearanceFlicker;
          const level = flickerState.on ? 1 : flicker.lampLevel;
          for (const n of flickerState.area.neons) n.setPower(flickerState.on ? 1 : flicker.neonLevel);
          for (const l of lamps) if (l.area === flickerState.area && !l.dead && l.dying <= 0) setLamp(l, level);
        }
      }
    },
    reset() {
      newRun();
    },
    /** Debug / testing: cut the power where the player stands right now. */
    forceCut() {
      if (enabled && !cut) startCut();
    },
  };
}
