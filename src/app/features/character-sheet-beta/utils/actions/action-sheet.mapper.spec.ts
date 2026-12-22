import { describe, expect, it } from 'vitest';
import { CharacterSheetResponse } from '../../../create-character/models/character-sheet-api.model';
import {
  CharacterSheetView,
  DisplayStat,
  DomainCardSummary,
  WeaponDisplay,
} from '../../../character-sheet/models/character-sheet-view.model';
import { ActionSheetSources, toActionSheet, toActionSources } from './action-sheet.mapper';
import { action, modify, saved, spend } from './testing/action-fixtures';

const stat = (modified: number): DisplayStat => ({ base: 0, modified, hasModifier: true, modifierSources: [] });
const card = (extra: Partial<DomainCardSummary>): DomainCardSummary => ({ id: 7, name: 'Lantern Wall', features: [], ...extra });
const weapon = (name: string, trait: string) => ({ name, trait }) as WeaponDisplay;

function sources(view: Partial<CharacterSheetView> = {}): ActionSheetSources {
  return {
    view: {
      stressMax: stat(6),
      hitPointMax: stat(7),
      armorScore: stat(4),
      proficiency: stat(2),
      stressMarked: 0,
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
    raw: { subclassCards: [{ id: 1, name: 'Example', spellcastingTrait: { trait: 'PRESENCE' } }] } as CharacterSheetResponse,
    hitPointMarked: 3,
    stressMarked: 5,
    armorMarked: 1,
    hopeHeld: 4,
    hopeCap: 7,
  };
}

describe('toActionSheet', () => {
  it('uses the live marked values and the modified maximums', () => {
    expect(toActionSheet(sources())).toMatchObject({
      hopeMarked: 4, hopeMax: 7,
      stressMarked: 5, stressMax: 6,
      hitPointMarked: 3, hitPointMax: 7,
      armorMarked: 1, armorMax: 4, armorEquipped: false,
      proficiency: 2,
    });
  });

  it('reads the traits, the Spellcast trait and the domains', () => {
    expect(toActionSheet(sources())).toMatchObject({
      traits: { AGILITY: 3, PRESENCE: 2 },
      spellcastTrait: 2,
      loadoutDomains: ['Ember'],
      vaultDomains: ['Tide'],
    });
  });

  it('takes the higher of two Spellcast traits', () => {
    const spellcasting = (trait: string) => ({ id: 1, name: 'Example', spellcastingTrait: { trait } });
    const raw = { subclassCards: [spellcasting('PRESENCE'), spellcasting('AGILITY')] } as CharacterSheetResponse;

    expect(toActionSheet({ ...sources(), raw })?.spellcastTrait).toBe(3);
  });

  it('collects attack and damage bonuses from equipped cards only', () => {
    const giving = (target: string, value: number) => card({
      name: target,
      features: [{
        name: '', description: '', tags: [], modifiers: [],
        actions: [action([modify({ target, operation: 'ADD', value })], { actionType: 'PASSIVE' })],
      }],
    });

    const sheet = toActionSheet(sources({
      equippedDomainCards: [giving('ATTACK_ROLL', 2)],
      vaultDomainCards: [giving('DAMAGE_ROLL', 10)],
    }));

    expect(sheet).toMatchObject({ attackBonuses: [{ label: 'ATTACK_ROLL', value: 2 }], damageBonuses: [] });
  });

  it('offers the trait of each equipped weapon', () => {
    const sheet = toActionSheet(sources({
      activePrimaryWeapon: weapon('Oak Club', 'Strength'),
      activeSecondaryWeapon: weapon('Sling', 'Agility'),
    }));

    expect(sheet?.attackTraits).toEqual([
      { label: 'Oak Club (Strength)', trait: 'STRENGTH' },
      { label: 'Sling (Agility)', trait: 'AGILITY' },
    ]);
  });

  it('offers Strength or Finesse without a weapon', () => {
    expect(toActionSheet(sources())?.attackTraits.map(({ trait }) => trait)).toEqual(['STRENGTH', 'FINESSE']);
  });

  it.each(['view', 'raw'] as const)('is null until the %s has loaded', key => {
    expect(toActionSheet({ ...sources(), [key]: null })).toBeNull();
  });
});

describe('toActionSources', () => {
  const raise = action([spend('HOPE')]);
  const feature = (name: string, actions?: DomainCardSummary['features'][number]['actions']) =>
    ({ name, description: '', tags: [], modifiers: [], actions });

  it('gives each feature with actions its own source', () => {
    const states = [saved({ used: 1 })];
    const book = card({ features: [feature('Raise', [raise]), feature('Lore', []), feature('Older')], actionStates: states, tokens: 2 });

    expect(toActionSources(book)).toEqual([{ cardId: 7, name: 'Raise', actions: [raise], states, tokens: 2 }]);
  });

  it('remembers the number last entered for each feature', () => {
    const book = card({ features: [feature('Raise', [raise]), feature('Lower', [{ ...raise, id: 42 }])] });

    expect(toActionSources(book, { 42: 3 }).map(({ lastAmount }) => lastAmount)).toEqual([undefined, 3]);
  });

  it('falls back to the card name, no state and no tokens', () => {
    expect(toActionSources(card({ features: [feature('', [raise])] })))
      .toEqual([{ cardId: 7, name: 'Lantern Wall', actions: [raise], states: [], tokens: 0 }]);
  });
});
