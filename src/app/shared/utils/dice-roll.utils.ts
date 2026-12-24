import { DICE_SIDES, DiceSelection, DieResult, RollReadingOptions, RollRequest } from '../models/dice-roller.model';

type Range = readonly [min: number, max: number];

/** The highest die of a roll; the first one when several tie. */
export function highestDie(dice: readonly DieResult[]): DieResult | undefined {
  return dice.reduce<DieResult | undefined>(
    (highest, die) => (highest && highest.value >= die.value ? highest : die),
    undefined,
  );
}

/** The lowest die of a roll; the first one when several tie. */
export function lowestDie(dice: readonly DieResult[]): DieResult | undefined {
  return dice.reduce<DieResult | undefined>((lowest, die) => (lowest && lowest.value <= die.value ? lowest : die), undefined);
}

/** The one die that counts, or undefined when all of them do. */
export function countedDie(dice: readonly DieResult[], { takeHighest, takeLowest }: RollReadingOptions): DieResult | undefined {
  if (takeHighest) return highestDie(dice);
  return takeLowest ? lowestDie(dice) : undefined;
}

/** The lowest and highest results a request can give. */
export function rollRange(request: RollRequest): Range {
  const ranges: Range[] = request.takeHighest || request.takeLowest
    ? [[1, Math.max(1, ...request.dice.map(({ type }) => DICE_SIDES[type]))]]
    : request.dice.map(poolRange);

  if (request.includeDuality) ranges.push([2, 24]);
  if (request.advantage === 'advantage') ranges.push([1, 6]);
  if (request.advantage === 'disadvantage') ranges.push([-6, -1]);
  for (const { value } of request.modifiers ?? []) ranges.push([value, value]);

  return ranges.reduce<Range>(([min, max], range) => [min + range[0], max + range[1]], [0, 0]);
}

/** A negative count subtracts its dice. */
function poolRange({ type, count }: DiceSelection): Range {
  const sides = DICE_SIDES[type];
  return count > 0 ? [count, count * sides] : [count * sides, count];
}
