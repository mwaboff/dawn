import { describe, expect, it } from 'vitest';

import { CharacterSheetView } from '../../../../character-sheet/models/character-sheet-view.model';
import { hpLeftText, partyNumbers, stressLeftText } from './party-numbers';

const stat = (modified: number) => ({ base: modified, modified, hasModifier: false, modifierSources: [] });

function sheet(overrides: Partial<CharacterSheetView> = {}): CharacterSheetView {
  return {
    level: 2,
    hitPointMax: stat(7), hitPointMarked: 2,
    stressMax: stat(6), stressMarked: 6,
    armorScore: stat(4), armorMax: 3, armorMarked: 1,
    hopeMarked: 2,
    evasion: stat(11),
    majorDamageThreshold: stat(8), severeDamageThreshold: stat(16),
    armorRestricted: false,
    ...overrides,
  } as CharacterSheetView;
}

describe('party numbers', () => {
  it('counts what is left from the sheet\'s own maximums', () => {
    expect(partyNumbers(sheet())).toEqual({
      level: 2, hpLeft: 5, stressLeft: 0, armorLeft: 3, hope: 2, evasion: 11, thresholds: '8 / 16',
    });
  });

  it('never goes below zero, when a slot is lost with its mark', () => {
    expect(partyNumbers(sheet({ hitPointMarked: 9 })).hpLeft).toBe(0);
  });

  it('withholds the thresholds of a restricted armor, and counts its slots as the sheet does', () => {
    const numbers = partyNumbers(sheet({ armorRestricted: true }));

    expect(numbers.thresholds).toBeNull();
    expect(numbers.armorLeft).toBe(2);
  });

  it('says in words that it is the last HP, that none are left, and that full Stress is Vulnerable', () => {
    expect([2, 1, 0].map(hpLeftText)).toEqual(['2 left', 'Last HP', 'No HP left']);
    expect([1, 0].map(stressLeftText)).toEqual(['1 left', 'Vulnerable']);
  });
});
