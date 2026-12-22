import { SubclassCardResponse } from '../../../shared/models/subclass-api.model';
import { CharacterSheetResponse } from '../../create-character/models/character-sheet-api.model';
import { AdvancementChoice } from '../models/level-up-api.model';
import { LevelUpPreviewChoices, previewLevelUp } from './level-up-preview.utils';

const SHEET = {
  id: 1, ownerId: 1, name: 'Wren', level: 2, proficiency: 2, evasion: 10,
  armorMax: 3, armorMarked: 0, majorDamageThreshold: 0, severeDamageThreshold: 0,
  agilityModifier: 2, agilityMarked: true, strengthModifier: 0, strengthMarked: false,
  finesseModifier: 1, finesseMarked: false, instinctModifier: 1, instinctMarked: false,
  presenceModifier: -1, presenceMarked: false, knowledgeModifier: 0, knowledgeMarked: false,
  hitPointMax: 6, hitPointMarked: 0, stressMax: 6, stressMarked: 0, hopeMax: 6, hopeMarked: 2, gold: 1,
  communityCardIds: [], ancestryCardIds: [], subclassCardIds: [], domainCardIds: [],
  equippedDomainCardIds: [], vaultDomainCardIds: [], experienceIds: [],
  experiences: [
    { id: 5, characterSheetId: 1, description: 'Sailor', modifier: 2 },
    { id: 6, characterSheetId: 1, description: 'Scholar', modifier: 2 },
  ],
  createdAt: '', lastModifiedAt: '',
} as CharacterSheetResponse;

const ARMOR = (restricted = false) => [{
  id: 1, armorId: 1, equipped: true,
  armor: { id: 1, name: 'Gambeson', baseScore: 3, baseMajorThreshold: 5, baseSevereThreshold: 11, features: [], restricted },
}] as unknown as CharacterSheetResponse['inventoryArmors'];

const SAME_TIER = { nextLevel: 3, currentTier: 2, nextTier: 2, tierTransition: false };
const NEW_TIER = { nextLevel: 5, currentTier: 2, nextTier: 3, tierTransition: true };

function preview(
  advancements: AdvancementChoice[],
  sheet: Partial<CharacterSheetResponse> = {},
  choices: Partial<LevelUpPreviewChoices> = {},
) {
  return previewLevelUp({ ...SHEET, ...sheet }, {
    options: SAME_TIER,
    advancements,
    newExperienceDescription: '',
    subclassCardLookup: () => undefined,
    companionHopeSlots: 0,
    ...choices,
  });
}

describe('previewLevelUp', () => {
  it('raises damage thresholds with the level, on top of armor', () => {
    expect(preview([], { inventoryArmors: ARMOR() }).stats).toEqual([
      { label: 'Major Threshold', before: 7, after: 8 },
      { label: 'Severe Threshold', before: 13, after: 14 },
    ]);
  });

  it('raises the severe threshold by two without armor, as the sheet does', () => {
    expect(preview([]).stats).toContainEqual({ label: 'Severe Threshold', before: 4, after: 6 });
  });

  it('leaves out armor numbers it cannot know', () => {
    const { stats, after } = preview([], { inventoryArmors: ARMOR(true) });

    expect(stats).toEqual([]);
    expect(after.armorRestricted).toBe(true);
  });

  it('counts a repeated advancement each time', () => {
    const { stats } = preview([{ type: 'GAIN_HP' }, { type: 'GAIN_HP' }]);

    expect(stats).toContainEqual({ label: 'Hit Points', before: 6, after: 8 });
  });

  it.each([
    ['GAIN_STRESS', 'Stress', 6],
    ['BOOST_EVASION', 'Evasion', 10],
    ['BOOST_PROFICIENCY', 'Proficiency', 2],
  ] as const)('applies %s to %s', (type, label, before) => {
    expect(preview([{ type }]).stats).toContainEqual({ label, before, after: before + 1 });
  });

  it('includes modifiers from what the character wears or is', () => {
    const inventoryArmors = ARMOR()!;
    inventoryArmors[0].armor!.features = [{ description: '', modifiers: [{ target: 'EVASION', operation: 'ADD', value: -1 }] }] as never;

    expect(preview([{ type: 'BOOST_EVASION' }], { inventoryArmors }).stats)
      .toContainEqual({ label: 'Evasion', before: 9, after: 10 });
  });

  it('boosts and marks the chosen traits', () => {
    const { traits, after } = preview([{ type: 'BOOST_TRAITS', traits: ['STRENGTH', 'PRESENCE'] }]);

    expect(traits).toEqual([{ label: 'Strength', before: 0, after: 1 }, { label: 'Presence', before: -1, after: 0 }]);
    expect(after.traits.filter(t => t.marked).map(t => t.name)).toEqual(['Agility', 'Strength', 'Presence']);
  });

  it('adds what a new subclass card gives, and shrugs at a card it cannot find', () => {
    const card = {
      id: 9, name: 'Stalwart', features: [{ modifiers: [{ target: 'HIT_POINT_MAX', operation: 'ADD', value: 1 }] }],
    } as unknown as SubclassCardResponse;
    const upgrade: AdvancementChoice[] = [{ type: 'UPGRADE_SUBCLASS', subclassCardId: 9 }];

    expect(preview(upgrade, {}, { subclassCardLookup: id => (id === 9 ? card : undefined) }).stats)
      .toContainEqual({ label: 'Hit Points', before: 6, after: 7 });
    expect(preview(upgrade).stats.map(s => s.label)).toEqual(['Major Threshold', 'Severe Threshold']);
  });

  it('steps the Combo Die up from its unset starting size', () => {
    expect(preview([{ type: 'UPGRADE_COMBO_DIE' }]).after.comboDie).toBe('D6');
  });

  describe('entering a new tier', () => {
    const enter = (advancements: AdvancementChoice[], newExperienceDescription = 'Saved the village') =>
      preview(advancements, { level: 4 }, { options: NEW_TIER, newExperienceDescription });

    it('gives Proficiency and the new Experience, which has no earlier value', () => {
      const { stats, experiences } = enter([]);

      expect(stats).toContainEqual({ label: 'Proficiency', before: 2, after: 3 });
      expect(experiences).toEqual([{ label: 'Saved the village', before: null, after: 2 }]);
    });

    it('boosts the new Experience along with an existing one', () => {
      expect(enter([{ type: 'BOOST_EXPERIENCES', experienceIds: [5], boostNewExperience: true }]).experiences).toEqual([
        { label: 'Sailor', before: 2, after: 3 },
        { label: 'Saved the village', before: null, after: 3 },
      ]);
    });

    it('waits for the new Experience to be described', () => {
      expect(enter([], '  ').experiences).toEqual([]);
    });

    it('clears trait marks before marking the traits boosted now', () => {
      const { after } = enter([{ type: 'BOOST_TRAITS', traits: ['FINESSE', 'INSTINCT'] }]);

      expect(after.traits.filter(t => t.marked).map(t => t.name)).toEqual(['Finesse', 'Instinct']);
    });
  });

  it('leaves the original sheet alone', () => {
    const sheet = structuredClone(SHEET);
    previewLevelUp(sheet, {
      options: NEW_TIER, advancements: [{ type: 'BOOST_TRAITS', traits: ['STRENGTH', 'FINESSE'] }, { type: 'BOOST_EXPERIENCES', experienceIds: [5, 6] }],
      newExperienceDescription: 'Saved the village', subclassCardLookup: () => undefined, companionHopeSlots: 0,
    });

    expect(sheet).toEqual(SHEET);
  });
});
