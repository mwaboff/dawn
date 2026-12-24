import { describe, expect, it } from 'vitest';

import { attackRoll, damageRolls } from './adversary-roll.utils';

describe('attackRoll', () => {
  it('is a d20 with the modifier', () => {
    expect(attackRoll('Marsh Warden', -1)).toMatchObject({
      dice: [{ type: 'd20', count: 1 }], label: 'Marsh Warden: attack', modifiers: [{ label: 'Attack', value: -1 }], takeHighest: undefined, takeLowest: undefined,
    });
    expect(attackRoll('Marsh Warden', 0).modifiers).toEqual([]);
  });

  it.each([
    ['advantage', { takeHighest: true, takeLowest: undefined }],
    ['disadvantage', { takeHighest: undefined, takeLowest: true }],
  ] as const)('has a second d20 with %s, of which one counts', (advantage, expected) => {
    expect(attackRoll('Marsh Warden', 2, advantage)).toMatchObject({ dice: [{ type: 'd20', count: 2 }], ...expected });
  });
});

describe('damageRolls', () => {
  const read = (damage?: string, isCritical = false) => damageRolls('Marsh Warden', damage, isCritical)
    .map(({ notation, request, isHalved }) => ({ notation, dice: request.dice, modifiers: request.modifiers!.map(({ value }) => value), isHalved }));

  it('reads dice with and without a modifier', () => {
    expect(read('2d6+3 phy')).toEqual([{ notation: '2d6+3', dice: [{ type: 'd6', count: 2 }], modifiers: [3], isHalved: false }]);
    expect(read('1d10-1 mag')).toEqual([{ notation: '1d10-1', dice: [{ type: 'd10', count: 1 }], modifiers: [-1], isHalved: false }]);
    expect(read('1d8 phy')[0].modifiers).toEqual([]);
  });

  it('has both ends of what a changed tier deals, and half of it for a weakened Horde', () => {
    expect(read('3d8+3 to 3d12+5 phy').map(({ notation, isHalved }) => [notation, isHalved])).toEqual([['3d8+3', false], ['3d12+5', false]]);
    expect(read('about half of 3d8+3 to 3d12+5 phy').every(({ isHalved }) => isHalved)).toBe(true);
  });

  it('adds the highest value of the dice to a critical, and the modifier only once', () => {
    expect(read('2d6+3 phy', true)[0].modifiers).toEqual([12, 3]);
    expect(damageRolls('Marsh Warden', '2d6 phy', true)[0].request.label).toBe('Marsh Warden: critical damage');
  });

  it('has nothing to roll for fixed damage, or none', () => {
    expect(read('4 phy')).toEqual([]);
    expect(read()).toEqual([]);
  });
});
