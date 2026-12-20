// Mounted on the existing animated bones so the mop swings with the hand and all
// props fall with Murray. The regular model owns and disposes the batched pieces.
export function dressJanitor(type, { upper, neck, arms, mat, block }) {
  function add(parent, pieces) {
    for (const { color, size, at, tilt = 0 } of pieces) {
      const mesh = block(mat(color), ...size, ...at, parent);
      mesh.rotation.z = tilt;
    }
  }
  add(upper, type.uniform);
  add(neck, type.cap);
  add(arms[1].elbow, type.mop);
}

/** Mopwater Murray holds his mop angled across/forward in his right hand with a rhythmic sweeping stride. */
export function poseJanitor(zombie, { upper, neck, arms }, walkPhase) {
  const move = Math.min(1, zombie.horizontalSpeed / Math.max(0.1, zombie.speed || 1));
  const sweep = Math.sin(walkPhase * 0.85) * (0.14 + 0.16 * move);
  upper.rotation.x = -0.14;
  upper.rotation.y += sweep * 0.35;
  neck.rotation.x = 0.08;
  // Right hand carries and sweeps the mop forward; left hand balances across his hip.
  arms[1].shoulder.rotation.x = -0.45 + Math.cos(walkPhase * 0.85) * 0.12 * move;
  arms[1].shoulder.rotation.y = -0.18 + sweep;
  arms[1].shoulder.rotation.z = -0.2;
  arms[1].elbow.rotation.x = 0.62;
  arms[0].shoulder.rotation.x = -0.22 - sweep * 0.4;
  arms[0].shoulder.rotation.z = 0.14;
  arms[0].elbow.rotation.x = 0.38;
}
