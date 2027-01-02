// =============================================================================
// PERFORMANCE CONFIG: the knobs of the speed-ups, and the budgets the tests hold the game to.
// Nothing here changes what the game does: a speed-up must give the same result as the slow way
// (tests/colliderGrid.test.js compares them), it only gets there sooner.
// History and the measured numbers: docs/history.md (15 November 2026, the performance pass).
// =============================================================================

export interface PerfCollisionGridConfig {
  cellSize: number;
  reach: number;
  minBoxes: number;
  buildAfterQueries: number;
  maxCells: number;
}

export interface PerfWarmupConfig {
  budgetMs: number;
  firstBatch: number;
  switchTimeoutMs: number;
}

export interface PerfSettingsConfig {
  sliderDebounceMs: number;
}

export interface PerfFirstFrameConfig {
  timeoutMs: number;
}

export interface PerfAmbienceConfig {
  mixIntervalSeconds: number;
  instantTurnRadians: number;
}

export interface PerfImpactGridConfig {
  cellSize: number;
}

export interface PerfNavConfig {
  cellsPerTick: number;
}

export interface PerfBatchingConfig {
  materialQuantize: number;
  atlasMaxSize: number;
  atlasMaxSource: number;
  atlasMaxArea: number;
  atlasPad: number;
}

export interface PerfShopperBakeConfig {
  lruEntries: number;
}

export interface PerfDrawBudgetConfig {
  perShot: number;
  average: number;
  potatoPerShot: number;
}

export interface PerfConfig {
  collisionGrid: PerfCollisionGridConfig;
  warmup: PerfWarmupConfig;
  firstFrame: PerfFirstFrameConfig;
  ambience: PerfAmbienceConfig;
  impactGrid: PerfImpactGridConfig;
  nav: PerfNavConfig;
  batching: PerfBatchingConfig;
  shopperBake: PerfShopperBakeConfig;
  drawBudget: PerfDrawBudgetConfig;
  settings: PerfSettingsConfig;
}

export const perf: PerfConfig = {
  // world/colliderGrid.ts: the collision boxes sorted into a grid, so a body reads the few boxes near it, not all ~670.
  collisionGrid: {
    cellSize: 2, // metres per cell (the mall is about 110 x 55 m: about 1,500 cells)
    reach: 1, // metres: a cell also lists every box within this of it, so one cell answers for any body up to this radius
    minBoxes: 48, // a shorter list is read whole (a test's handful of boxes, a single hitbox)
    buildAfterQueries: 8, // a list is only sorted once it has been asked this often (a throwaway list never is)
    maxCells: 200000, // a list spread wider than this many cells is read whole (a stray box a kilometre away)
  },

  // fx/shaderWarmup.js: after the shaders are compiled in the background, every object is drawn once into one pixel so its
  // textures are uploaded before you first look at it. That work is spread over frames:
  warmup: {
    budgetMs: 6, // milliseconds of it per frame (a frame at 60 fps has 16.7)
    firstBatch: 24, // objects in the first draw; the batch then grows or shrinks to fit the budget
    switchTimeoutMs: 4000, // max wait for an async recompile after switching graphics settings before drawing anyway
  },

  // fx/shaderWarmup.js createFirstFrameGate: the title draws no 3D until the shaders it needs are compiled in the background.
  firstFrame: {
    timeoutMs: 20000, // ...or until this long has passed (a slow or stuck compile): then it draws and compiles what it needs
  },

  // game/ambience.js: how often the continuous ambient mix re-runs wall occlusion rays.
  ambience: {
    mixIntervalSeconds: 0.1, // 10 Hz (60 Hz audio panning/occlusion is indistinguishable from 10 Hz)
    instantTurnRadians: 0.5, // sudden snap/teleport turns bypass the throttle immediately
  },

  // fx/impactMarks.js: 2D XZ spatial grid for the ~2,200 still meshes so wall hits only test meshes along the ray.
  impactGrid: {
    cellSize: 4, // metres per cell
  },

  // zombies/navigation.ts: double-buffered time-slicing for flow-field refreshes so 4 Hz floods never spike a single tick.
  nav: {
    cellsPerTick: 3500, // max Dijkstra cell expansions per 60 Hz tick (full open mall ~14k cells -> 4 ticks)
  },

  // world/staticBatch.js: roughness/metalness step for merging untextured standard materials (0 = exact match),
  // and automatic per-room sign/poster canvas atlasing parameters.
  batching: {
    materialQuantize: 0.05,
    atlasMaxSize: 2048,
    atlasMaxSource: 1024, // leave pre-built 2048px multi-sign atlases untouched
    atlasMaxArea: 393216, // 768x512 max per tile so huge 1024x1024 decals don't punch holes in sign atlases
    atlasPad: 4, // 2 px extruded gutter per side prevents mipmap bleed at grazing angles
  },

  // zombies/shopperBake.js: LRU cap of zero-ref baked bone geometries retained mid-run to avoid combat GC churn.
  shopperBake: {
    lruEntries: 256,
  },

  // tests/drawBudget.test.js: the most things any benchmark shot may ask the graphics card to draw (counted headless: the
  // map and its props, no gun, zombies or post-processing), every door open. Set a little over what the mall draws today.
  drawBudget: {
    perShot: 900, // (15 November 2026: the worst is one end of the Food Court dolly, 829; the hallway 668, Level 2 678)
    average: 400, // over the 14 shots (356 today; 590 before a room seen through a doorway stopped being drawn whole)
    potatoPerShot: 540, // with Far objects and Small detail at Close (the worst today: 483)
  },

  // ui/settingsMenu.ts: wait this long during a drag of an expensive GPU slider (renderScale) before reallocating targets.
  settings: {
    sliderDebounceMs: 160,
  },
};
