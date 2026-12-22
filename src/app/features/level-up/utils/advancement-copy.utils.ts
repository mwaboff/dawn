import { CharacterSheetView } from '../../character-sheet/models/character-sheet-view.model';
import { pickPrompt } from '../../../shared/utils/flow-steps.utils';
import { formatComboDie, stepComboDie } from '../../character-sheet/utils/combo-die.utils';
import { AdvancementChoice, AdvancementType, AvailableAdvancement } from '../models/level-up-api.model';
import {
  ADVANCEMENT_SLOTS,
  areAdvancementsComplete,
  canAddAdvancement,
  countOfType,
  EXPERIENCES_PER_BOOST,
  isChoiceConfigured,
  slotsUsed,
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
  taken: number,
  picks: number,
): StatChange | null {
  const raise = (stat: string, current: number): StatChange =>
    ({ stat, before: `${current + taken}`, after: `${current + taken + picks}` });

  switch (type) {
    case 'GAIN_HP': return raise('Hit Points', sheet.hitPointMax.modified);
    case 'GAIN_STRESS': return raise('Stress', sheet.stressMax.modified);
    case 'BOOST_EVASION': return raise('Evasion', sheet.evasion.modified);
    case 'BOOST_PROFICIENCY': return raise('Proficiency', sheet.proficiency.modified);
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
