import { CharacterSheetView } from '../../character-sheet/models/character-sheet-view.model';
import { pickPrompt } from '../../../shared/utils/flow-steps.utils';
import { formatComboDie, stepComboDie } from '../../character-sheet/utils/combo-die.utils';
import { AdvancementChoice, AdvancementType, AvailableAdvancement } from '../models/level-up-api.model';
import {
  ADVANCEMENT_SLOTS,
  areAdvancementsComplete,
  boostableTraits,
  canAddAdvancement,
  countOfType,
  EXPERIENCES_PER_BOOST,
  isChoiceConfigured,
  slotsUsed,
  TierChange,
  TRAITS_PER_BOOST,
} from './advancement-selection.utils';

const LABELS: Record<AdvancementType, string> = {
  BOOST_TRAITS: 'Boost Traits',
  GAIN_HP: 'Boost HP Max',
  GAIN_STRESS: 'Boost Stress Max',
  BOOST_EXPERIENCES: 'Boost Experiences',
  GAIN_DOMAIN_CARD: 'Gain Extra Domain Card',
  BOOST_EVASION: 'Boost Evasion',
  UPGRADE_SUBCLASS: 'Upgrade Subclass',
  BOOST_PROFICIENCY: 'Boost Proficiency',
  MULTICLASS: 'Multiclass',
  FEATURE_DOMAIN_CARD: 'Bonus Domain Card',
  UPGRADE_COMBO_DIE: 'Upgrade Combo Die',
};

export function advancementLabel(type: AdvancementType): string {
  return LABELS[type] ?? type;
}

export interface StatChange {
  stat: string;
  before: string;
  after: string;
}

/** The number an option changes, `picks` more times after `taken` earlier picks of the same option. */
export function statChange(
  type: AdvancementType,
  sheet: CharacterSheetView,
  change: TierChange,
  taken: number,
  picks: number,
): StatChange | null {
  const raise = (stat: string, current: number): StatChange =>
    ({ stat, before: `${current + taken}`, after: `${current + taken + picks}` });

  switch (type) {
    case 'GAIN_HP': return raise('Hit Points', sheet.hitPointMax.modified);
    case 'GAIN_STRESS': return raise('Stress', sheet.stressMax.modified);
    case 'BOOST_EVASION': return raise('Evasion', sheet.evasion.modified);
    // A new tier raises Proficiency by itself, before the advancements apply.
    case 'BOOST_PROFICIENCY': return raise('Proficiency', sheet.proficiency.modified + (change.tierTransition ? 1 : 0));
    case 'UPGRADE_COMBO_DIE': return {
      stat: 'Combo Die',
      before: formatComboDie(stepComboDie(sheet.comboDie, taken)),
      after: formatComboDie(stepComboDie(sheet.comboDie, taken + picks)),
    };
    default: return null;
  }
}

export const BOTH_SLOTS_USED = 'Both slots are used. Remove an advancement to choose another.';

/** Why one more pick of `option` is refused; null exactly when `canAddAdvancement` allows it. */
export function addBlockedReason(
  option: AvailableAdvancement,
  choices: readonly AdvancementChoice[],
  available: readonly AvailableAdvancement[],
): string | null {
  if (canAddAdvancement(option, choices, available)) return null;
  if (option.remaining <= 0) return option.unavailableReason ?? 'You have none left.';

  const clash = choices.find(c => option.mutuallyExclusiveWith.includes(c.type));
  if (clash) return `Cannot be combined with ${advancementLabel(clash.type)}.`;
  if (slotsUsed(choices, available) >= ADVANCEMENT_SLOTS) return BOTH_SLOTS_USED;
  if (countOfType(choices, option.type) >= option.remaining) return 'You have already chosen this and have none left.';
  return `Needs both slots. Remove ${advancementLabel(choices[0].type)} to choose it.`;
}

/**
 * Why a pick of `option` could be added but never finished; null when it can be. The server refuses
 * the same choices. Two boosts in one level-up can't share a trait, but they can share Experiences.
 */
export function unfinishableReason(
  option: AvailableAdvancement,
  choices: readonly AdvancementChoice[],
  sheet: Pick<CharacterSheetView, 'traits' | 'experiences'>,
  change: TierChange,
): string | null {
  if (option.type === 'BOOST_TRAITS') {
    const chosen = countOfType(choices, 'BOOST_TRAITS');
    const left = boostableTraits(sheet, change).length - chosen * TRAITS_PER_BOOST;
    if (left >= TRAITS_PER_BOOST) return null;
    return chosen > 0
      ? `Needs two more unmarked traits. You have ${noneOrOne(left)} left.`
      : `Needs two unmarked traits. You have ${noneOrOne(left)}.`;
  }
  if (option.type === 'BOOST_EXPERIENCES') {
    // The Experience a new tier brings can be one of the two.
    const available = sheet.experiences.length + (change.tierTransition ? 1 : 0);
    return available >= EXPERIENCES_PER_BOOST ? null : `Needs two Experiences. You have ${noneOrOne(available)}.`;
  }
  return null;
}

function noneOrOne(count: number): string {
  return count > 0 ? 'one' : 'none';
}

/** The first thing left to do; null exactly when `areAdvancementsComplete`. */
export function missingAdvancement(
  choices: readonly AdvancementChoice[],
  available: readonly AvailableAdvancement[],
): string | null {
  if (areAdvancementsComplete(choices, available)) return null;

  const unfinished = choices.find(c => !isChoiceConfigured(c));
  const used = slotsUsed(choices, available);
  // One option can fill both slots, so the first prompt gives no number.
  const prompt = unfinished ? configurePrompt(unfinished)
    : used === 0 ? 'Choose your advancements to continue.'
    : pickPrompt('Choose', used, ADVANCEMENT_SLOTS, 'advancement');
  return prompt ?? 'Change your advancements to continue.';
}

function configurePrompt(choice: AdvancementChoice): string | null {
  switch (choice.type) {
    case 'BOOST_TRAITS':
      return pickPrompt('Choose', choice.traits?.length ?? 0, TRAITS_PER_BOOST, 'trait');
    case 'BOOST_EXPERIENCES':
      return pickPrompt(
        'Choose', (choice.experienceIds?.length ?? 0) + (choice.boostNewExperience ? 1 : 0), EXPERIENCES_PER_BOOST, 'Experience',
      );
    case 'UPGRADE_SUBCLASS':
      return 'Choose your subclass upgrade to continue.';
    default:
      return choice.subclassCardId == null
        ? 'Choose your new class to continue.'
        : 'Choose your new domain to continue.';
  }
}
