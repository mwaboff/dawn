import { describe, expect, it } from 'vitest';
import { FeatureActionResponse, StepModifierResponse } from '../../../../shared/models/feature-action-api.model';
import { CharacterSheetResponse } from '../../../create-character/models/character-sheet-api.model';
import { mapToCharacterSheetView } from '../../../character-sheet/utils/character-sheet-view.mapper';
import { cardBonuses, experienceStats } from './card-bonuses.utils';
import { action, giftChoice, modify, saved, studyChoice } from './testing/action-fixtures';

const add = (target: string, value: number, extra: Partial<StepModifierResponse> = {}): StepModifierResponse =>
  ({ target, operation: 'ADD', value, ...extra });
const from = (target: string, valueSource: StepModifierResponse['valueSource']): StepModifierResponse =>
  ({ target, operation: 'ADD', valueSource });
const passive = (...modifiers: StepModifierResponse[]) =>
  action(modifiers.map(modifier => modify(modifier)), { actionType: 'PASSIVE' });

/** A sheet whose equipped cards have one feature each, with the given action. IDs start at 7. */
function rawWith(actions: FeatureActionResponse[], extra: Partial<CharacterSheetResponse> = {}): CharacterSheetResponse {
  const cards = actions.map((only, index) => ({
    id: 7 + index,
    name: `Card ${index + 1}`,
    features: [{ id: index, description: 'Invented.', actions: [only] }],
  }));
  return {
    level: 5,
    evasion: 10,
    proficiency: 2,
    agilityModifier: 1,
    presenceModifier: 0,
    knowledgeModifier: 3,
    hitPointMax: 6,
    hitPointMarked: 0,
    stressMax: 6,
    stressMarked: 2,
    hopeMax: 6,
    hopeMarked: 2,
    subclassCards: [{ id: 1, name: 'Example', spellcastingTrait: { trait: 'KNOWLEDGE' } }],
    domainCards: cards,
    equippedDomainCardIds: cards.map(({ id }) => id),
    vaultDomainCardIds: [],
    ...extra,
  } as unknown as CharacterSheetResponse;
}

const viewOf = (raw: CharacterSheetResponse) => mapToCharacterSheetView(raw, cardBonuses(raw));
const traitOf = (raw: CharacterSheetResponse, name: string) =>
  viewOf(raw).traits.find(trait => trait.name === name)!.modifier;

describe('cardBonuses', () => {
  it('changes the stat and names the card', () => {
    expect(viewOf(rawWith([passive(add('EVASION', 1))])).evasion).toEqual({
      base: 10,
      modified: 11,
      hasModifier: true,
      modifierSources: [{ sourceName: 'Card 1', operation: 'ADD', value: 1 }],
    });
  });

  it('starts calculated bonuses from what the fixed ones make of the sheet', () => {
    const raw = rawWith([passive(from('EVASION', 'HALF_AGILITY')), passive(add('AGILITY', 2))]);

    // Half of 1 + 2, rounded up.
    expect(viewOf(raw).evasion.modified).toBe(12);
  });

  it('raises a trait and the Spellcast trait it is set to only once', () => {
    const boost = passive(add('PRESENCE', 2), add('KNOWLEDGE', 2));
    const equal = passive({ target: 'PRESENCE', operation: 'SET', valueSource: 'SPELLCAST_TRAIT' });

    expect(traitOf(rawWith([boost, equal]), 'Presence').modified).toBe(5);
    expect(traitOf(rawWith([equal, boost]), 'Presence').modified).toBe(5);
  });

  it('counts a chosen Stress slot when it checks whether all are marked', () => {
    const whenFull = passive(add('PROFICIENCY', 1, { condition: { stat: 'STRESS_UNMARKED', comparator: 'EQ', value: 0 } }));
    const chosen = { featureActionStates: [saved({ chosenOptions: ['calm', 'health'] })] };
    const proficiencyWith = (stressMarked: number) =>
      viewOf(rawWith([giftChoice, whenFull], { ...chosen, stressMarked })).proficiency.modified;

    expect(proficiencyWith(6)).toBe(2);
    expect(proficiencyWith(7)).toBe(3);
  });

  it('counts a bonus once when the feature also has it as an ordinary modifier', () => {
    const raw = rawWith([passive(add('EVASION', 1))]);
    raw.domainCards![0].features![0].modifiers = [{ id: 1, target: 'EVASION', operation: 'ADD', value: 1 }] as never;

    expect(viewOf(raw).evasion.modified).toBe(11);
  });

  it.each(['SET', 'MULTIPLY'] as const)('leaves %s out of attack and damage rolls, which are only added to', operation => {
    const weapon = { id: 10, name: 'Oak Club', trait: 'AGILITY', damage: { diceCount: 1, diceType: 'D8', modifier: 0 } };
    const inventoryWeapons = [{ id: 100, weaponId: 10, equipped: true, slot: 'PRIMARY', weapon }];
    const raw = rawWith(
      [passive({ target: 'ATTACK_ROLL', operation, value: 5 }, { target: 'DAMAGE_ROLL', operation, value: 5 })],
      { inventoryWeapons } as Partial<CharacterSheetResponse>,
    );

    expect(cardBonuses(raw)).toEqual([]);
    expect(viewOf(raw).activePrimaryWeapon?.damage).toBe('1d8 Mag');
  });

  it('leaves out a bonus that comes to nothing', () => {
    const raw = rawWith([passive(from('MAJOR_DAMAGE_THRESHOLD', 'STRESS_MARKED'))], { stressMarked: 0 });

    expect(cardBonuses(raw)).toEqual([]);
  });

  it('follows a card into the vault, except for what was chosen once', () => {
    const vaulted = { equippedDomainCardIds: [], vaultDomainCardIds: [7] };

    expect(cardBonuses(rawWith([passive(add('EVASION', 1))], vaulted))).toEqual([]);
    expect(viewOf(rawWith([giftChoice], {
      ...vaulted,
      featureActionStates: [saved({ chosenOptions: ['health', 'calm'] })],
    })).hitPointMax.modified).toBe(7);
  });
});

describe('experienceStats', () => {
  it('raises only the chosen Experience and names the card', () => {
    const raw = rawWith([studyChoice], { featureActionStates: [saved({ chosenOptions: ['deep'], experienceIds: [12] })] });
    const experiences = [
      { id: 11, description: 'Sailor', modifier: 2 },
      { id: 12, description: 'Night Watch', modifier: 3 },
    ];

    const [sailor, nightWatch] = experienceStats(experiences, cardBonuses(raw));

    expect(sailor.modifier).toMatchObject({ modified: 2, hasModifier: false });
    expect(nightWatch.modifier).toMatchObject({
      base: 3,
      modified: 6,
      modifierSources: [{ sourceName: 'Card 1', operation: 'ADD', value: 3 }],
    });
  });
});
