// =============================================================================
// WHO IS A ZOMBIE TARGET?
//
// A shootable (weapons/hitscan.ts) can be a real zombie, Sunny, a NO REFUNDS sign, a practice dummy or a
// test-range prop. Area effects and equipment should hurt every real zombie, including the ones that pay
// nothing (Skylar's fans, the test range's pen zombies: `noRewards` only stops payouts and stats); they
// must never touch Sunny, the signs, or a dummy. A real zombie always has a `type`; Sunny and the signs are
// flagged so a type-like shape on them can't slip through either.
// =============================================================================

/** The fields that mark something as a real zombie target (rather than Sunny, a sign or a dummy). */
export interface ZombieTargetLike {
  type?: unknown;
  isSunny?: unknown;
  isRefundSign?: unknown;
}

export function isZombieTarget(target: unknown): target is ZombieTargetLike {
  const candidate = (target ?? null) as ZombieTargetLike | null;
  return Boolean(candidate?.type) && !candidate?.isSunny && !candidate?.isRefundSign;
}
