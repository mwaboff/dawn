import { CharacterSheetView, TraitDisplay } from '../../character-sheet/models/character-sheet-view.model';
import { AdvancementChoice, AdvancementType, AvailableAdvancement, LevelUpOptionsResponse } from '../models/level-up-api.model';

/** Every level-up spends exactly this many advancement slots. */
export const ADVANCEMENT_SLOTS = 2;

export const TRAITS_PER_BOOST = 2;
export const EXPERIENCES_PER_BOOST = 2;

export function countOfType(choices: readonly AdvancementChoice[], type: AdvancementType): number {
  return choices.filter(c => c.type === type).length;
}

export function slotsUsed(
  choices: readonly AdvancementChoice[],
  available: readonly AvailableAdvancement[],
): number {
  return choices.reduce((total, c) => total + (available.find(a => a.type === c.type)?.cost ?? 1), 0);
}

/** Whether one more pick of `option` is legal on top of `choices`. */
export function canAddAdvancement(
  option: AvailableAdvancement,
  choices: readonly AdvancementChoice[],
  available: readonly AvailableAdvancement[],
): boolean {
  if (countOfType(choices, option.type) >= option.remaining) return false;
  if (slotsUsed(choices, available) + option.cost > ADVANCEMENT_SLOTS) return false;
  return !choices.some(c => option.mutuallyExclusiveWith.includes(c.type));
}

/** Whether picking an option leaves the player something more to choose in this step. */
export function needsConfiguration(type: AdvancementType): boolean {
  return !isChoiceConfigured({ type });
}

/** Whether a choice has everything it needs, looked at on its own. */
export function isChoiceConfigured(choice: AdvancementChoice): boolean {
  switch (choice.type) {
    case 'BOOST_TRAITS':
      return new Set(choice.traits).size === TRAITS_PER_BOOST;
    case 'BOOST_EXPERIENCES':
      return new Set(choice.experienceIds).size + (choice.boostNewExperience ? 1 : 0) === EXPERIENCES_PER_BOOST;
    case 'UPGRADE_SUBCLASS':
      return choice.subclassCardId != null;
    case 'MULTICLASS':
      return choice.subclassCardId != null && choice.multiclassDomainId != null;
    default:
      return true;
  }
}

/** Whether the choices fill the level-up's slots legally, with every choice fully configured. */
export function areAdvancementsComplete(
  choices: readonly AdvancementChoice[],
  available: readonly AvailableAdvancement[],
): boolean {
  if (slotsUsed(choices, available) !== ADVANCEMENT_SLOTS) return false;

  const everyPickLegal = choices.every((choice, i) => {
    const option = available.find(a => a.type === choice.type);
    return option !== undefined && canAddAdvancement(option, choices.slice(0, i), available);
  });
  if (!everyPickLegal || !choices.every(isChoiceConfigured)) return false;

  const traits = choices.flatMap(c => c.traits ?? []);
  const subclassCardIds = choices.flatMap(c => c.subclassCardId ?? []);
  return new Set(traits).size === traits.length && new Set(subclassCardIds).size === subclassCardIds.length;
}

export type TierChange = Pick<LevelUpOptionsResponse, 'tierTransition' | 'nextTier'>;

/** Entering tier 3 or 4 clears the marks on every trait before the advancements apply. */
export function clearsTraitMarks(change: TierChange): boolean {
  return change.tierTransition && (change.nextTier === 3 || change.nextTier === 4);
}

/** The traits a Boost Traits pick can choose from at this level-up. */
export function boostableTraits(sheet: Pick<CharacterSheetView, 'traits'>, change: TierChange): TraitDisplay[] {
  return clearsTraitMarks(change) ? sheet.traits : sheet.traits.filter(t => !t.marked);
}
