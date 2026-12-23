import { CharacterSheetResponse } from '../../../create-character/models/character-sheet-api.model';
import { DisplayStat, ExperienceDisplay } from '../../../character-sheet/models/character-sheet-view.model';
import { mapToCharacterSheetView } from '../../../character-sheet/utils/character-sheet-view.mapper';
import { applyModifiers } from '../../../character-sheet/utils/modifier-calculator.utils';
import { CardBonus } from '../../models/card-action.model';
import { toActionSheet, toActionSources } from './action-sheet.mapper';
import { chosenBonuses } from './one-time-choice.utils';
import { calculatedBonuses, fixedBonuses } from './standing-bonuses.utils';

/** An Experience with the bonuses the character's cards give it. */
export interface ExperienceStat {
  readonly id: number;
  readonly description: string;
  readonly modifier: DisplayStat;
}

/**
 * Every bonus the character's domain cards give at the moment. They come from the cards' actions
 * only: a card's ordinary modifiers repeat some of the same bonuses, and would count them twice.
 */
export function cardBonuses(raw: CharacterSheetResponse): CardBonus[] {
  const { domainCards, equippedDomainCards } = mapToCharacterSheetView(raw);
  const equipped = equippedDomainCards.flatMap(card => toActionSources(card));
  const sheetWith = (bonuses: readonly CardBonus[]) =>
    toActionSheet(raw, mapToCharacterSheetView(raw, bonuses), bonuses);

  // Each kind can depend on the ones before it: a chosen Stress slot changes when all are marked.
  const chosen = chosenBonuses(domainCards.flatMap(card => toActionSources(card)));
  const fixed = [...chosen, ...fixedBonuses(equipped, sheetWith(chosen))];
  const all = [...fixed, ...calculatedBonuses(equipped, sheetWith(fixed))];
  return all.filter(({ operation, value }) => operation !== 'ADD' || value !== 0);
}

export function experienceStats(
  experiences: readonly ExperienceDisplay[],
  bonuses: readonly CardBonus[],
): ExperienceStat[] {
  return experiences.map(({ id, description, modifier }) => ({
    id,
    description,
    modifier: applyModifiers(
      modifier,
      bonuses.filter(({ experienceId }) => experienceId === id),
      'BONUS_EXPERIENCE_MODIFIER',
    ),
  }));
}
