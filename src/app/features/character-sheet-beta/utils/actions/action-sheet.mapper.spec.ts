import { describe, expect, it } from 'vitest';
import { CharacterSheetResponse } from '../../../create-character/models/character-sheet-api.model';
import {
  CharacterSheetView,
  DisplayStat,
  DomainCardSummary,
  FeatureDisplay,
  WeaponDisplay,
} from '../../../character-sheet/models/character-sheet-view.model';
import { ActionSheet, AttackTrait, CardBonus } from '../../models/card-action.model';
import { toActionSheet, toActionSources } from './action-sheet.mapper';
import { action, saved, spend } from './testing/action-fixtures';

const stat = (modified: number): DisplayStat => ({ base: 0, modified, hasModifier: true, modifierSources: [] });
const card = (extra: Partial<DomainCardSummary>): DomainCardSummary => ({ id: 7, name: 'Lantern Wall', features: [], ...extra });
const weapon = (name: string, trait: string) => ({ name, trait, features: [] as FeatureDisplay[] }) as WeaponDisplay;

const spellcasting = (trait: string) =>
  ({ id: 1, name: 'Example', spellcastingTrait: { trait, description: '', examples: '' } });

function sheetOf(
  view: Partial<CharacterSheetView> = {},
  raw: Partial<CharacterSheetResponse> = {},
  bonuses: CardBonus[] = [],
): ActionSheet {
  return toActionSheet(
    { subclassCards: [spellcasting('PRESENCE')], ...raw } as CharacterSheetResponse,
    {
      hopeMarked: 4,
      hopeMax: stat(6),
      stressMarked: 5,
      stressMax: stat(6),
      hitPointMarked: 3,
      hitPointMax: stat(7),
      armorMarked: 1,
      armorScore: stat(4),
      proficiency: stat(2),
      traits: [
        { name: 'Agility', abbreviation: 'AGI', modifier: stat(3), marked: false },
        { name: 'Presence', abbreviation: 'PRE', modifier: stat(2), marked: false },
      ],
      activePrimaryWeapon: null,
      activeSecondaryWeapon: null,
      activeArmor: null,
      equippedDomainCards: [card({ domainName: 'Ember' }), card({ restricted: true })],
      vaultDomainCards: [card({ domainName: 'Tide' })],
      ...view,
    } as CharacterSheetView,
    bonuses,
  );
}

describe('toActionSheet', () => {
  it('uses the marked values and the modified maximums', () => {
    expect(sheetOf()).toMatchObject({
      hopeMarked: 4, hopeMax: 6,
      stressMarked: 5, stressMax: 6,
      hitPointMarked: 3, hitPointMax: 7,
      armorMarked: 1, armorMax: 4, armorEquipped: false,
      proficiency: 2,
    });
  });

  it('adds the Hope slots a companion gives, and holds no more Hope than fits', () => {
    expect(sheetOf({ hopeMarked: 9 }, { companionGrantedHopeSlots: 2 })).toMatchObject({ hopeMarked: 8, hopeMax: 8 });
  });

  it('reads the traits, the Spellcast trait and the domains', () => {
    expect(sheetOf()).toMatchObject({
      traits: { AGILITY: 3, PRESENCE: 2 },
      spellcastTrait: 2,
      loadoutDomains: ['Ember'],
      vaultDomains: ['Tide'],
    });
  });

  it('takes the higher of two Spellcast traits', () => {
    expect(sheetOf({}, { subclassCards: [spellcasting('PRESENCE'), spellcasting('AGILITY')] }).spellcastTrait).toBe(3);
  });

  it('takes the bonuses to rolls from the ones it is given', () => {
    const sheet = sheetOf({}, {}, [{ target: 'ATTACK_ROLL', operation: 'ADD', value: 2, sourceName: 'Keen Edge' }]);

    expect(sheet).toMatchObject({ attackBonuses: [{ label: 'Keen Edge', value: 2 }], damageBonuses: [] });
  });

  it('offers the trait and own attack bonus of each equipped weapon', () => {
    const features = [{
      name: 'Balanced', description: '', tags: [],
      modifiers: [{ label: '', target: 'ATTACK_ROLL', operation: 'ADD' as const, value: 1 }],
    }];
    const club = { label: 'Oak Club (Strength)', trait: 'STRENGTH', bonuses: [{ label: 'Balanced', value: 1 }] };

    const sheet = sheetOf({
      activePrimaryWeapon: { ...weapon('Oak Club', 'Strength'), features },
      activeSecondaryWeapon: weapon('Sling', 'Agility'),
    });

    expect(sheet.attackTraits).toEqual([club, { label: 'Sling (Agility)', trait: 'AGILITY', bonuses: [] }]);
    expect(sheet.primaryAttackTraits).toEqual([club]);
  });

  it('offers Strength or Finesse without a weapon, or without the primary one', () => {
    const traitsOf = (attacks: readonly AttackTrait[]) => attacks.map(({ trait }) => trait);

    expect(traitsOf(sheetOf().attackTraits)).toEqual(['STRENGTH', 'FINESSE']);
    expect(traitsOf(sheetOf({ activeSecondaryWeapon: weapon('Sling', 'Agility') }).primaryAttackTraits))
      .toEqual(['STRENGTH', 'FINESSE']);
  });
});

describe('toActionSources', () => {
  const raise = action([spend('HOPE')]);
  const feature = (name: string, actions?: DomainCardSummary['features'][number]['actions']) =>
    ({ name, description: 'Invented.', tags: [], modifiers: [], actions });

  it('gives each feature with actions its own source', () => {
    const states = [saved({ used: 1 })];
    const book = card({ features: [feature('Raise', [raise]), feature('Lore', []), feature('Older')], actionStates: states, tokens: 2 });

    expect(toActionSources(book)).toEqual([
      { cardId: 7, name: 'Raise', description: 'Invented.', actions: [raise], states, tokens: 2 },
    ]);
  });

  it('remembers the number last entered for each feature', () => {
    const book = card({ features: [feature('Raise', [raise]), feature('Lower', [{ ...raise, id: 42 }])] });

    expect(toActionSources(book, { 42: 3 }).map(({ lastAmount }) => lastAmount)).toEqual([undefined, 3]);
  });

  it('falls back to the card name, no state and no tokens', () => {
    expect(toActionSources(card({ features: [feature('', [raise])] })))
      .toEqual([
        { cardId: 7, name: 'Lantern Wall', description: 'Invented.', actions: [raise], states: [], tokens: 0 },
      ]);
  });
});
