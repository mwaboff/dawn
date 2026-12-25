/** What the damage of an adversary's standard attack depends on during a fight. */
export interface DamageSource {
  /** As in the stat block, such as "1d8+3 phy". */
  readonly printed?: string;
  readonly featureNames: readonly string[];
  readonly hitPointsMarked: number;
  readonly hitPointMax: number;
  /** For an adversary changed to another tier: what that tier deals, such as "2d6+3 to 2d12+4". */
  readonly tierDamage?: string;
}

export interface ShownDamage {
  readonly damage?: string;
  /** What it was, if it is something else now. */
  readonly before?: string;
}

/** A Horde deals less once half its HP or more is marked. Its feature "Horde (1d4+1)" says how much. */
export function isWeakenedHorde({ featureNames, hitPointsMarked, hitPointMax }: DamageSource): boolean {
  return weakenedDamage(featureNames) !== undefined && hitPointsMarked * 2 >= hitPointMax;
}

export function shownDamage(source: DamageSource): ShownDamage {
  const { printed, featureNames, tierDamage } = source;
  const damageType = printed?.split(' ')[1];
  const withType = (damage: string) => [damage, damageType].filter(Boolean).join(' ');

  // The rules have no other numbers for a Minion: it deals a fixed amount, not dice.
  if (tierDamage && minionNumber(featureNames) === undefined) {
    // Nor any for a weakened Horde in another tier, only that it deals about half.
    return { damage: withType(isWeakenedHorde(source) ? `about half of ${tierDamage}` : tierDamage), before: printed };
  }
  const weakened = weakenedDamage(featureNames);
  return weakened !== undefined && isWeakenedHorde(source) ? { damage: withType(weakened), before: printed } : { damage: printed };
}

/** "phy" and "mag" as words, for where there is room. */
export function spelledOutDamage(damage: string): string {
  return damage.replace(/\bphy\b/, 'physical').replace(/\bmag\b/, 'magic');
}

/** The number of a Minion's feature "Minion (4)": that much damage beyond the first defeats one more. */
export function minionNumber(featureNames: readonly string[]): number | undefined {
  const number = inBrackets('Minion', featureNames);
  return number === undefined ? undefined : Number(number);
}

function weakenedDamage(featureNames: readonly string[]): string | undefined {
  return inBrackets('Horde', featureNames);
}

function inBrackets(feature: 'Horde' | 'Minion', featureNames: readonly string[]): string | undefined {
  const pattern = new RegExp(`^${feature} \\(([\\dd+-]+)\\)`);
  return featureNames.map(name => pattern.exec(name)?.[1]).find(found => found !== undefined);
}
