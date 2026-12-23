/**
 * `Feature.timing` is null on every row in the DB (a known, deferred data issue -- see
 * `adversary.mapper.spec.ts`). The printed timing survives in the name instead, after a spaced
 * dash: `"Relentless (3) - Passive"`, `"Earth Eruption - Action"`. Two things can follow it:
 *
 * - a tag in brackets that names the adversary, `"Tail Slam - Action [Marsh Drake]"`. It only keeps
 *   rows with the same name apart, so it is dropped.
 * - a rule, `"Slow Doom - Reaction: Countdown (6)"`. It stays in the name.
 *
 * A name with no recognized timing is returned unchanged.
 *
 * Shared between `adversary.mapper.ts` and `environment.mapper.ts` -- both catalog entities print
 * their Features in the identical `Name - Timing` convention (Core ch. 4), so this is one parsing
 * rule, not two.
 */
const FEATURE_TIMING = /^(.+?)\s+-\s+(Passive|Action|Reaction|Evolution)(?:\s*:\s*(.+?))?(?:\s*\[[^\]]*\])?$/i;

export function parseFeatureTiming(name: string): { name: string; timing?: string } {
  const match = FEATURE_TIMING.exec(name);
  if (!match) return { name };

  const [, cleanName, timing, rule] = match;
  return {
    name: rule ? `${cleanName}: ${rule}` : cleanName,
    timing: timing.charAt(0).toUpperCase() + timing.slice(1).toLowerCase(),
  };
}
