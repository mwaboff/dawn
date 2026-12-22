import { SubclassCardResponse } from '../../../shared/models/subclass-api.model';
import { CharacterSheetView, DisplayStat } from '../../character-sheet/models/character-sheet-view.model';
import { mapToCharacterSheetView } from '../../character-sheet/utils/character-sheet-view.mapper';
import { stepComboDie } from '../../character-sheet/utils/combo-die.utils';
import { CharacterSheetResponse } from '../../create-character/models/character-sheet-api.model';
import { AdvancementChoice, CompanionTrainingSelection, LevelUpOptionsResponse, TraitEnum } from '../models/level-up-api.model';
import { CompanionApiResponse } from '../../../shared/models/companion-api.model';

/** Levels at which entering a new tier also clears the marks on traits. */
const LEVELS_CLEARING_TRAIT_MARKS: readonly number[] = [5, 8];
const NEW_EXPERIENCE_MODIFIER = 2;
/** Stands in for the id the server gives the new Experience. */
const NEW_EXPERIENCE_ID = -1;

export interface StatChange {
  label: string;
  /** Null for something the character does not have yet, such as a new Experience. */
  before: number | null;
  after: number;
}

export interface LevelUpPreview {
  before: CharacterSheetView;
  after: CharacterSheetView;
  /** Only what changes, each in the order the character sheet lists it. */
  stats: StatChange[];
  traits: StatChange[];
  experiences: StatChange[];
}

/** Everything the player has chosen that changes a number on the sheet. */
export interface LevelUpPreviewChoices {
  options: Pick<LevelUpOptionsResponse, 'nextLevel' | 'currentTier' | 'nextTier' | 'tierTransition'>;
  advancements: readonly AdvancementChoice[];
  newExperienceDescription: string;
  subclassCardLookup: (id: number) => SubclassCardResponse | undefined;
  /** See `hopeSlotsFromCompanions`. */
  companionHopeSlots: number;
}

/**
 * Hope slots the character gains through companions in this level-up: from training taken now, and
 * from what a restored companion already knew. Light in the Dark is the only training that changes
 * the character's own numbers.
 */
export function hopeSlotsFromCompanions(
  trainings: readonly CompanionTrainingSelection[],
  restored: CompanionApiResponse | undefined,
): number {
  return [...trainings, ...(restored?.trainings ?? [])].filter(({ option }) => option === 'LIGHT_IN_THE_DARK').length;
}

/**
 * The character before and after this level-up, as the sheet will show them. Applies the choices the
 * way the server does, then runs both through the sheet's own mapper, so equipment, card modifiers
 * and damage thresholds are worked out by the same code and the preview cannot disagree with the
 * sheet.
 *
 * With `after.armorRestricted`, armor score and damage thresholds are unknown rather than zero, so
 * they are left out of `stats`.
 */
export function previewLevelUp(sheet: CharacterSheetResponse, choices: LevelUpPreviewChoices): LevelUpPreview {
  const hopeSlots = sheet.companionGrantedHopeSlots ?? 0;
  const before = withCompanionHope(mapToCharacterSheetView(sheet), hopeSlots);
  const after = withCompanionHope(mapToCharacterSheetView(applyLevelUp(sheet, choices)), hopeSlots + choices.companionHopeSlots);

  return {
    before,
    after,
    stats: statChanges(before, after),
    traits: before.traits.flatMap((trait, i) =>
      changed(trait.name, trait.modifier.modified, after.traits[i].modifier.modified)),
    experiences: after.experiences.flatMap(experience => {
      const previous = before.experiences.find(e => e.id === experience.id);
      return changed(experience.description, previous?.modifier ?? null, experience.modifier);
    }),
  };
}

/** The sheet draws companion slots beside the character's own. Here they count as one total. */
function withCompanionHope(view: CharacterSheetView, slots: number): CharacterSheetView {
  return { ...view, hopeMax: { ...view.hopeMax, modified: view.hopeMax.modified + slots } };
}

function applyLevelUp(sheet: CharacterSheetResponse, choices: LevelUpPreviewChoices): CharacterSheetResponse {
  const { options, advancements, newExperienceDescription } = choices;
  let next: CharacterSheetResponse = { ...sheet, level: options.nextLevel };

  if (options.tierTransition || options.nextTier !== options.currentTier) {
    next = {
      ...next,
      ...(LEVELS_CLEARING_TRAIT_MARKS.includes(options.nextLevel) ? CLEARED_TRAIT_MARKS : {}),
      proficiency: next.proficiency + 1,
    };
    const description = newExperienceDescription.trim();
    if (description) {
      next.experiences = [
        ...(next.experiences ?? []),
        { id: NEW_EXPERIENCE_ID, characterSheetId: sheet.id, description, modifier: NEW_EXPERIENCE_MODIFIER },
      ];
    }
  }

  return advancements.reduce((current, choice) => applyAdvancement(current, choice, choices.subclassCardLookup), next);
}

function applyAdvancement(
  sheet: CharacterSheetResponse,
  choice: AdvancementChoice,
  subclassCardLookup: LevelUpPreviewChoices['subclassCardLookup'],
): CharacterSheetResponse {
  switch (choice.type) {
    case 'GAIN_HP':
      return { ...sheet, hitPointMax: sheet.hitPointMax + 1 };
    case 'GAIN_STRESS':
      return { ...sheet, stressMax: sheet.stressMax + 1 };
    case 'BOOST_EVASION':
      return { ...sheet, evasion: sheet.evasion + 1 };
    case 'BOOST_PROFICIENCY':
      return { ...sheet, proficiency: sheet.proficiency + 1 };
    case 'UPGRADE_COMBO_DIE':
      return { ...sheet, comboDie: stepComboDie(sheet.comboDie, 1) };
    case 'BOOST_TRAITS':
      return (choice.traits ?? []).reduce(boostTrait, sheet);
    case 'BOOST_EXPERIENCES': {
      const boosted = new Set(choice.experienceIds ?? []);
      if (choice.boostNewExperience) boosted.add(NEW_EXPERIENCE_ID);
      return {
        ...sheet,
        experiences: sheet.experiences?.map(e => (boosted.has(e.id) ? { ...e, modifier: e.modifier + 1 } : e)),
      };
    }
    case 'UPGRADE_SUBCLASS':
    case 'MULTICLASS': {
      const card = choice.subclassCardId == null ? undefined : subclassCardLookup(choice.subclassCardId);
      if (!card) return sheet;
      return { ...sheet, subclassCards: [...(sheet.subclassCards ?? []), card] };
    }
    case 'GAIN_DOMAIN_CARD':
    case 'FEATURE_DOMAIN_CARD':
      return sheet;
  }
}

const TRAIT_FIELDS = {
  AGILITY: { modifier: 'agilityModifier', marked: 'agilityMarked' },
  STRENGTH: { modifier: 'strengthModifier', marked: 'strengthMarked' },
  FINESSE: { modifier: 'finesseModifier', marked: 'finesseMarked' },
  INSTINCT: { modifier: 'instinctModifier', marked: 'instinctMarked' },
  PRESENCE: { modifier: 'presenceModifier', marked: 'presenceMarked' },
  KNOWLEDGE: { modifier: 'knowledgeModifier', marked: 'knowledgeMarked' },
} as const satisfies Record<TraitEnum, { modifier: keyof CharacterSheetResponse; marked: keyof CharacterSheetResponse }>;

const CLEARED_TRAIT_MARKS = Object.fromEntries(
  Object.values(TRAIT_FIELDS).map(({ marked }) => [marked, false]),
) as Record<(typeof TRAIT_FIELDS)[TraitEnum]['marked'], boolean>;

function boostTrait(sheet: CharacterSheetResponse, trait: TraitEnum): CharacterSheetResponse {
  const { modifier, marked } = TRAIT_FIELDS[trait];
  return { ...sheet, [modifier]: sheet[modifier] + 1, [marked]: true };
}

function statChanges(before: CharacterSheetView, after: CharacterSheetView): StatChange[] {
  const stat = (label: string, pick: (view: CharacterSheetView) => DisplayStat) =>
    changed(label, pick(before).modified, pick(after).modified);

  return [
    ...stat('Evasion', view => view.evasion),
    ...(after.armorRestricted ? [] : stat('Armor Score', view => view.armorScore)),
    ...stat('Hit Points', view => view.hitPointMax),
    ...stat('Stress', view => view.stressMax),
    ...stat('Hope', view => view.hopeMax),
    ...stat('Proficiency', view => view.proficiency),
    ...(after.armorRestricted ? [] : [
      ...stat('Major Threshold', view => view.majorDamageThreshold),
      ...stat('Severe Threshold', view => view.severeDamageThreshold),
    ]),
  ];
}

function changed(label: string, before: number | null, after: number): StatChange[] {
  return before === after ? [] : [{ label, before, after }];
}
