/**
 * Two-proportion z-test: is variant B's rate really different from A's, or just noise?
 * Returns null when either side has too few emails to say anything.
 */
export type AbVerdict = { z: number; significant: boolean; winner: "A" | "B" | null } | null;

export const MIN_PER_VARIANT = 20;

export function compareRates(hitsA: number, nA: number, hitsB: number, nB: number): AbVerdict {
  if (nA < MIN_PER_VARIANT || nB < MIN_PER_VARIANT) return null;
  const pA = hitsA / nA;
  const pB = hitsB / nB;
  const p = (hitsA + hitsB) / (nA + nB);
  const se = Math.sqrt(p * (1 - p) * (1 / nA + 1 / nB));
  if (se === 0) return { z: 0, significant: false, winner: null };
  const z = (pB - pA) / se;
  const significant = Math.abs(z) >= 1.96; // 95% confidence, two-sided
  return { z, significant, winner: significant ? (z > 0 ? "B" : "A") : null };
}
