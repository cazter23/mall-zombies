// =============================================================================
// ZONE COLOUR GRADING (visual overhaul, zone lighting): each area of the map has a GRADE (exposure, tint, saturation,
// contrast; config/look.ts `grading`), and the view eases towards the grade of the area the camera is in. The front of the
// mall stays bright; back of house goes dark and sickly, with the screen edges closing in (vignette). Visual only: nothing in the game reads it.
//
//   map.gradeZones  [{ grade, minX, maxX, minZ, maxZ, minY?, maxY? }]   first match wins (list small areas first);
//                   outside every zone = grading.fallback
//   const grading = createZoneGrading({ zones, grades, fallback, blendSeconds })
//   grading.update(dt, position, enabled, mood) -> the current grade (eased; NEUTRAL_GRADE while disabled)
//     mood (the horror layer, map.horror.state): { exposure (x every grade), decay (0..1: the `lateHours` grade multiplied
//     on by that much), cut: { grades, level } (those areas blend towards the `powerCut` grade by level) }
//   grading.snap(position)   jump straight to that spot's grade (no easing)
// fx/postProcessing.ts applies a grade: exposure through the tone mapping, tint / saturation / contrast in its grade pass;
// main.ts turns fog / fogColor into the scene's haze (0 while switched off).
// =============================================================================

export type GradeRgb = [number, number, number];

export interface ZoneGradeInput {
  exposure?: number;
  tint?: readonly number[];
  saturation?: number;
  contrast?: number;
  vignette?: number;
  fog?: number;
  fogColor?: number | readonly number[];
  fogBlend?: number;
}

export interface ZoneGrade {
  exposure: number;
  tint: GradeRgb;
  saturation: number;
  contrast: number;
  vignette: number;
  fog: number;
  fogColor: GradeRgb;
}

export interface GradeZone {
  grade: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
}

export interface GradePoint {
  x: number;
  y: number;
  z: number;
}

export interface ZoneGradingMoodStage extends ZoneGradeInput {
  level: number;
}

export interface ZoneGradingMoodCut {
  grades: readonly string[];
  level: number;
}

export interface ZoneGradingMood {
  exposure?: number;
  decay?: number;
  cut?: ZoneGradingMoodCut | null;
  stage?: ZoneGradingMoodStage | null;
}

export interface ZoneGradingOptions {
  zones?: readonly GradeZone[];
  grades: Record<string, ZoneGradeInput | undefined>;
  fallback: string;
  blendSeconds?: number;
}

export interface ZoneGrading {
  readonly current: ZoneGrade;
  update(dt: number, position: GradePoint, enabled?: boolean, mood?: ZoneGradingMood | null, overdrive?: boolean): ZoneGrade;
  snap(position: GradePoint): ZoneGrade;
}

export const NEUTRAL_GRADE: Readonly<{
  exposure: number;
  tint: readonly [number, number, number];
  saturation: number;
  contrast: number;
  vignette: number;
  fog: number;
  fogColor: readonly [number, number, number];
}> = Object.freeze({
  exposure: 1,
  tint: Object.freeze([1, 1, 1] as const),
  saturation: 1,
  contrast: 1,
  vignette: 0,
  fog: 0,
  fogColor: Object.freeze([1, 1, 1] as const),
});

// A grade's fogColor is a hex colour in the config; the grade carries it as [r, g, b] (0..1, sRGB) so it can ease.
const rgbOf = (c: number | readonly number[]): GradeRgb =>
  (Array.isArray(c) ? [c[0], c[1], c[2]] : [(((c as number) >> 16) & 255) / 255, (((c as number) >> 8) & 255) / 255, ((c as number) & 255) / 255]);

/** The id of the grade for a position (the first zone containing it), or null. */
export function gradeZoneAt(zones: readonly GradeZone[] | null | undefined, p: GradePoint): string | null {
  if (!zones) return null;
  for (const z of zones) {
    if (p.x < z.minX || p.x > z.maxX || p.z < z.minZ || p.z > z.maxZ) continue;
    if (p.y < (z.minY ?? -Infinity) || p.y > (z.maxY ?? Infinity)) continue;
    return z.grade;
  }
  return null;
}

export function createZoneGrading({ zones = [], grades, fallback, blendSeconds = 0.8 }: ZoneGradingOptions): ZoneGrading {
  const full = (g?: ZoneGradeInput | null): ZoneGrade => ({
    exposure: g?.exposure ?? NEUTRAL_GRADE.exposure,
    saturation: g?.saturation ?? NEUTRAL_GRADE.saturation,
    contrast: g?.contrast ?? NEUTRAL_GRADE.contrast,
    vignette: g?.vignette ?? NEUTRAL_GRADE.vignette,
    fog: g?.fog ?? NEUTRAL_GRADE.fog,
    tint: [...(g?.tint ?? NEUTRAL_GRADE.tint)] as GradeRgb,
    fogColor: rgbOf(g?.fogColor ?? NEUTRAL_GRADE.fogColor),
  });
  const gradeFor = (id: string | null): ZoneGrade => {
    const g = id != null ? grades[id] : null;
    if (id != null && !g) throw new Error(`zoneGrading: unknown grade "${id}"`);
    return full(g ?? grades[fallback] ?? NEUTRAL_GRADE);
  };
  for (const z of zones) gradeFor(z.grade); // (a typo in the map's zones fails at load, not on the first visit)

  const current = full(NEUTRAL_GRADE);
  const copy = (from: ZoneGrade): void => {
    current.exposure = from.exposure;
    current.saturation = from.saturation;
    current.contrast = from.contrast;
    current.vignette = from.vignette;
    current.fog = from.fog;
    for (let i = 0; i < 3; i++) { current.tint[i] = from.tint[i]; current.fogColor[i] = from.fogColor[i]; }
  };
  const targetAt = (position: GradePoint, mood: ZoneGradingMood | null = null, overdrive = false): ZoneGrade => {
    const id = gradeZoneAt(zones, position) ?? fallback;
    const target = gradeFor(id);
    if (overdrive && id === 'cinemaScreen') {
      target.exposure *= .91;
      target.tint[0] *= 1.12;
      target.tint[2] *= .83;
    }
    // Late hours (mood.decay 0..1): the `lateHours` grade multiplied onto this area's own (vignette added), so a dark
    // back-of-house room gets darker too instead of being pulled towards an average.
    const decay = mood?.decay ?? 0;
    if (decay > 0 && grades.lateHours) {
      const late = gradeFor('lateHours');
      const toward = (value: number): number => 1 + (value - 1) * decay;
      target.exposure *= toward(late.exposure);
      target.saturation *= toward(late.saturation);
      target.contrast *= toward(late.contrast);
      target.vignette += late.vignette * decay;
      target.fog += late.fog * decay;
      for (let i = 0; i < 3; i++) target.tint[i] *= toward(late.tint[i]);
      if (grades.lateHours.fogColor != null) {
        const fogK = (grades.lateHours.fogBlend ?? 0.55) * decay;
        for (let i = 0; i < 3; i++) target.fogColor[i] += (late.fogColor[i] - target.fogColor[i]) * fogK;
      }
    }
    const cut = mood?.cut;
    if (cut && cut.level > 0 && grades.powerCut && cut.grades.includes(id)) {
      const red = gradeFor('powerCut');
      const k = cut.level;
      target.exposure += (red.exposure - target.exposure) * k;
      target.saturation += (red.saturation - target.saturation) * k;
      target.contrast += (red.contrast - target.contrast) * k;
      target.vignette += (red.vignette - target.vignette) * k;
      target.fog += (red.fog - target.fog) * k;
      for (let i = 0; i < 3; i++) {
        target.tint[i] += (red.tint[i] - target.tint[i]) * k;
        target.fogColor[i] += (red.fogColor[i] - target.fogColor[i]) * k;
      }
    }
    const stage = mood?.stage;
    if (stage && stage.level > 0) {
      const st = full(stage);
      const k = Math.min(1, Math.max(0, stage.level));
      target.exposure += (st.exposure - target.exposure) * k;
      target.saturation += (st.saturation - target.saturation) * k;
      target.contrast += (st.contrast - target.contrast) * k;
      target.vignette += (st.vignette - target.vignette) * k;
      target.fog += (st.fog - target.fog) * k;
      for (let i = 0; i < 3; i++) {
        target.tint[i] += (st.tint[i] - target.tint[i]) * k;
        target.fogColor[i] += (st.fogColor[i] - target.fogColor[i]) * k;
      }
    }
    target.exposure *= mood?.exposure ?? 1;
    return target;
  };

  return {
    get current() {
      return current;
    },
    update(dt: number, position: GradePoint, enabled = true, mood: ZoneGradingMood | null = null, overdrive = false) {
      const target = enabled ? targetAt(position, mood, overdrive) : NEUTRAL_GRADE;
      const blend = (mood?.cut?.level ?? 0) > 0 ? Math.min(blendSeconds, 0.08) : blendSeconds; // (a power cut is instant)
      const k = blend > 0 ? 1 - Math.exp(-Math.max(0, dt) / blend) : 1;
      current.exposure += (target.exposure - current.exposure) * k;
      current.saturation += (target.saturation - current.saturation) * k;
      current.contrast += (target.contrast - current.contrast) * k;
      current.vignette += (target.vignette - current.vignette) * k;
      current.fog += (target.fog - current.fog) * k;
      for (let i = 0; i < 3; i++) {
        current.tint[i] += (target.tint[i] - current.tint[i]) * k;
        current.fogColor[i] += (target.fogColor[i] - current.fogColor[i]) * k;
      }
      return current;
    },
    snap(position: GradePoint) {
      copy(targetAt(position));
      return current;
    },
  };
}
