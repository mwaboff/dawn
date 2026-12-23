import { describe, expect, it } from 'vitest';
import { CharacterSheetResponse } from '../../../create-character/models/character-sheet-api.model';
import { mapToCharacterSheetView } from '../../../character-sheet/utils/character-sheet-view.mapper';
import { countsOnSheet } from './sheet-stats.utils';

/** Every stat an action can change, except rolls and Experiences, which have rules of their own. */
const STATS = [
  'AGILITY', 'STRENGTH', 'FINESSE', 'INSTINCT', 'PRESENCE', 'KNOWLEDGE',
  'EVASION', 'PROFICIENCY', 'ARMOR_SCORE', 'HIT_POINT_MAX', 'STRESS_MAX', 'HOPE_MAX',
  'MAJOR_DAMAGE_THRESHOLD', 'SEVERE_DAMAGE_THRESHOLD',
  'ARMOR_MAX', 'GOLD', 'PRIMARY_DAMAGE_ROLL', 'BONUS_DOMAIN_CARD_SELECTIONS',
];

const raw = {
  level: 1, evasion: 10, proficiency: 2, hitPointMax: 6, stressMax: 6, hopeMax: 6, armorMax: 3, gold: 10,
  agilityModifier: 2, strengthModifier: 1, finesseModifier: 1, instinctModifier: 0, presenceModifier: 0, knowledgeModifier: -1,
  inventoryWeapons: [{
    id: 1, weaponId: 10, equipped: true, slot: 'PRIMARY',
    weapon: { id: 10, name: 'Oak Club', damage: { diceCount: 1, diceType: 'D8', modifier: 1 } },
  }],
} as unknown as CharacterSheetResponse;

describe('countsOnSheet', () => {
  // Goes straight to the mapper, because `cardBonuses` has already left out what doesn't count.
  it.each(STATS)('agrees with what the sheet works out for %s', target => {
    const bonus = { target, operation: 'ADD' as const, value: 5, sourceName: 'Lantern Wall' };
    const changesSheet =
      JSON.stringify(mapToCharacterSheetView(raw, [bonus])) !== JSON.stringify(mapToCharacterSheetView(raw));

    expect(countsOnSheet(bonus, { actionType: 'PASSIVE' })).toBe(changesSheet);
  });
});
