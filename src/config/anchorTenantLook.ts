// =============================================================================
// ANCHOR TENANT LOOK: procedural 1986 neon-and-CRT cosmic horror geometry
// (zombies/bosses/anchorTenantModel.js). All dimensions, colours, ring orbits,
// orbiting CRT sub-screens, and trailing VHS/receipt tendrils live here.
// =============================================================================

export const anchorTenantLook = {
  hoverY: 2.05,
  bobAmplitude: 0.22,
  bobSpeed: 1.85,
  descentHeight: 7.4,
  colors: {
    obsidian: 0x161124,
    brass: 0xd9b157,
    crtShell: 0x262134,
    crtScreen: 0x220c2c,
    eyeCore: 0xff2ea6,
    eyeCyan: 0x3ef2ff,
    eyePhase3: 0xfff0f8,
    ringOuter: 0xff2ea6,
    ringMid: 0x3ef2ff,
    ringInner: 0xb05cff,
    tapeBlack: 0x14101c,
    receiptPaper: 0xf4ebd8,
    receiptInk: 0xff44a8,
  },
  core: {
    prismRadius: 0.72,
    prismScale: [0.92, 1.38, 0.92],
    crownRadius: 0.34,
    crownOffsetY: 1.08,
    spireOffsetY: -1.06,
    brassRibs: 4,
  },
  crtEye: {
    bezel: [0.84, 0.64, 0.56],
    screen: [0.68, 0.48, 0.04],
    screenZ: -0.285,
    irisRadius: 0.17,
    pupilRadius: 0.085,
    eyeZ: -0.315,
    antennaLen: 0.42,
  },
  rings: [
    // Innermost neon halo (active Phase 1+)
    { radius: 1.24, tube: 0.042, colorKey: 'ringOuter', tilt: [0.38, 0, 0.22], speed: [0.7, 1.15, 0.45], minPhase: 1 },
    // Middle electric-cyan halo (ignites Phase 2+)
    { radius: 1.56, tube: 0.036, colorKey: 'ringMid', tilt: [-0.62, 0.3, -0.45], speed: [-0.95, 0.85, -0.6], minPhase: 2 },
    // Outer void-violet halo (ignites Phase 3)
    { radius: 1.88, tube: 0.032, colorKey: 'ringInner', tilt: [1.05, -0.4, 0.72], speed: [1.3, -1.25, 0.95], minPhase: 3 },
  ],
  subMonitors: {
    count: 4,
    orbitRadius: 1.62,
    orbitSpeed: 0.78,
    verticalSpread: 0.48,
    size: [0.36, 0.28, 0.26],
    screenSize: [0.28, 0.20, 0.02],
  },
  tendrils: {
    count: 6,
    ringRadius: 0.46,
    segments: 4,
    segmentHeight: 0.34,
    width: 0.11,
    thickness: 0.018,
    swaySpeed: 3.1,
    swayAmplitude: 0.16,
  },
  death: {
    implodeSeconds: 2.6,
    burstSpeed: 5.4,
  },
};
