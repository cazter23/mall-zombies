// =============================================================================
// WHO IS A ZOMBIE TARGET?
//
// A shootable (weapons/hitscan.js) can be a real zombie, Sunny, a NO REFUNDS sign, a practice dummy or a
// test-range prop. Area effects and equipment should hurt every real zombie, including the ones that pay
// nothing (Skylar's fans, the test range's pen zombies: `noRewards` only stops payouts and stats); they
// must never touch Sunny, the signs, or a dummy. A real zombie always has a `type`; Sunny and the signs are
// flagged so a type-like shape on them can't slip through either.
// =============================================================================

export function isZombieTarget(target) {
  return Boolean(target?.type) && !target.isSunny && !target.isRefundSign;
}
