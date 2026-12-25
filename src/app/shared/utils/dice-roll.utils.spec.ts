import { DieResult } from '../models/dice-roller.model';
import { countedDie, highestDie, lowestDie, rollRange } from './dice-roll.utils';

describe('highestDie', () => {
  it('finds the highest die', () => {
    const dice: DieResult[] = [{ type: 'd20', value: 4 }, { type: 'd20', value: 17 }, { type: 'd20', value: 9 }];

    expect(highestDie(dice)).toBe(dice[1]);
  });

  it('picks the first of several tied dice', () => {
    const dice: DieResult[] = [{ type: 'd4', value: 1 }, { type: 'd4', value: 3 }, { type: 'd4', value: 3 }];

    expect(highestDie(dice)).toBe(dice[1]);
  });

  it('is undefined without dice', () => {
    expect(highestDie([])).toBeUndefined();
  });
});

describe('lowestDie', () => {
  it('finds the lowest die, the first of several tied ones', () => {
    const dice: DieResult[] = [{ type: 'd20', value: 4 }, { type: 'd20', value: 2 }, { type: 'd20', value: 2 }];

    expect(lowestDie(dice)).toBe(dice[1]);
    expect(lowestDie([])).toBeUndefined();
  });
});

describe('countedDie', () => {
  it('is the highest, the lowest, or none in particular', () => {
    const dice: DieResult[] = [{ type: 'd20', value: 4 }, { type: 'd20', value: 17 }];

    expect(countedDie(dice, { takeHighest: true })).toBe(dice[1]);
    expect(countedDie(dice, { takeLowest: true })).toBe(dice[0]);
    expect(countedDie(dice, {})).toBeUndefined();
  });
});

describe('rollRange', () => {
  it('spans every pool, subtracting negative ones', () => {
    const range = rollRange({
      dice: [{ type: 'd8', count: 2 }, { type: 'd4', count: -1 }],
      includeDuality: false,
    });

    expect(range).toEqual([2 - 4, 16 - 1]);
  });

  it('includes the duality dice and modifiers', () => {
    const range = rollRange({
      dice: [],
      includeDuality: true,
      modifiers: [{ label: 'Agility', value: 2 }, { label: 'Bruised', value: -1 }],
    });

    expect(range).toEqual([3, 25]);
  });

  it.each([
    ['advantage', [3, 30]],
    ['disadvantage', [-4, 23]],
  ] as const)('includes the %s die', (advantage, expected) => {
    expect(rollRange({ dice: [], includeDuality: true, advantage })).toEqual(expected);
  });

  it('spans a single die when only the highest counts', () => {
    const range = rollRange({
      dice: [{ type: 'd20', count: 5 }],
      includeDuality: false,
      takeHighest: true,
    });

    expect(range).toEqual([1, 20]);
  });
});
