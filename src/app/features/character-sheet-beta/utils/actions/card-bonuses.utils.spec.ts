import { describe, expect, it } from 'vitest';
import { FeatureActionResponse, StepModifierResponse } from '../../../../shared/models/feature-action-api.model';
import { CharacterSheetResponse } from '../../../create-character/models/character-sheet-api.model';
import { mapToCharacterSheetView } from '../../../character-sheet/utils/character-sheet-view.mapper';
import { cardBonuses } from './card-bonuses.utils';
import { action, modify } from './testing/action-fixtures';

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

  it('counts a bonus once when the feature also has it as an ordinary modifier', () => {
    const raw = rawWith([passive(add('EVASION', 1))]);
    raw.domainCards![0].features![0].modifiers = [{ id: 1, target: 'EVASION', operation: 'ADD', value: 1 }] as never;

    expect(viewOf(raw).evasion.modified).toBe(11);
  });

  it('leaves out a bonus that comes to nothing', () => {
    const raw = rawWith([passive(from('MAJOR_DAMAGE_THRESHOLD', 'STRESS_MARKED'))], { stressMarked: 0 });

    expect(cardBonuses(raw)).toEqual([]);
  });

  it('goes away with the card in the vault', () => {
    expect(cardBonuses(rawWith([passive(add('EVASION', 1))], { equippedDomainCardIds: [], vaultDomainCardIds: [7] })))
      .toEqual([]);
  });
});
