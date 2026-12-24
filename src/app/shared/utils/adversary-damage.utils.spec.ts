import { describe, expect, it } from 'vitest';

import { DamageSource, isWeakenedHorde, minionNumber, shownDamage, spelledOutDamage } from './adversary-damage.utils';

function source(overrides: Partial<DamageSource> = {}): DamageSource {
  return { printed: '2d6+3 phy', featureNames: [], hitPointsMarked: 0, hitPointMax: 5, ...overrides };
}

const horde = (hitPointsMarked: number, hitPointMax = 5) => source({ featureNames: ['Howl', 'Horde (1d6+1)'], hitPointsMarked, hitPointMax });

describe('the damage of an adversary', () => {
  it('is the printed one, whatever is marked', () => {
    expect(shownDamage(source({ hitPointsMarked: 5 }))).toEqual({ damage: '2d6+3 phy' });
  });

  it.each([
    { marked: 2, max: 5, damage: '2d6+3 phy', isWeakened: false },
    { marked: 3, max: 5, damage: '1d6+1 phy', isWeakened: true },
    { marked: 2, max: 4, damage: '1d6+1 phy', isWeakened: true },
  ])('of a Horde with $marked of $max HP marked is $damage', ({ marked, max, damage, isWeakened }) => {
    expect(shownDamage(horde(marked, max)).damage).toBe(damage);
    expect(isWeakenedHorde(horde(marked, max))).toBe(isWeakened);
  });

  it('says what it was when it is another one now', () => {
    expect(shownDamage(horde(5)).before).toBe('2d6+3 phy');
    expect(shownDamage(source({ tierDamage: '3d8+3 to 3d12+5' }))).toEqual({ damage: '3d8+3 to 3d12+5 phy', before: '2d6+3 phy' });
  });

  it('of a weakened Horde in another tier is about half, because the rules give no number', () => {
    expect(shownDamage({ ...horde(3), tierDamage: '3d8+3 to 3d12+5' }).damage).toBe('about half of 3d8+3 to 3d12+5 phy');
  });

  it('of a Minion stays the printed one in another tier', () => {
    expect(shownDamage(source({ printed: '3 phy', featureNames: ['Minion (4)'], tierDamage: '3d8+3 to 3d12+5' }))).toEqual({ damage: '3 phy' });
  });
});

describe('spelledOutDamage', () => {
  it('has the kind of damage as a word', () => {
    expect(spelledOutDamage('about half of 3d8+3 to 3d12+5 phy')).toBe('about half of 3d8+3 to 3d12+5 physical');
    expect(spelledOutDamage('1d6 mag')).toBe('1d6 magic');
    expect(spelledOutDamage('1d6')).toBe('1d6');
  });
});

describe('minionNumber', () => {
  it('is the one in the name of the feature', () => {
    expect(minionNumber(['Swarm', 'Minion (11)'])).toBe(11);
    expect(minionNumber(['Horde (1d6)', 'Minion of the Deep'])).toBeUndefined();
  });
});
