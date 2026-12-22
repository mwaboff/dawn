import { describe, expect, it } from 'vitest';
import { canEquipTradeIn, loadoutFit } from './loadout-limit.utils';

describe('loadoutFit', () => {
  it.each<[number, number, string]>([
    [1, 4, 'fits'],
    [2, 3, 'fits'],
    [1, 5, 'needs-unequip'],
    [2, 4, 'needs-unequip'],
    [2, 5, 'too-many'],
    [3, 4, 'too-many'],
  ])('%i new cards with %i of 5 equipped: %s', (newCards, equipped, expected) => {
    expect(loadoutFit(newCards, equipped, 5)).toBe(expected);
  });
});

describe('canEquipTradeIn', () => {
  it('allows it when a slot is free', () => {
    expect(canEquipTradeIn([1, 2, 3, 4], 9, 5)).toBe(true);
  });

  it('refuses it when the loadout is full and the card given up is in the vault', () => {
    expect(canEquipTradeIn([1, 2, 3, 4, 5], 9, 5)).toBe(false);
  });

  it('allows it when the card given up frees a slot', () => {
    expect(canEquipTradeIn([1, 2, 3, 4, 5], 5, 5)).toBe(true);
  });
});
