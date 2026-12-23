import { CharacterSheetResponse } from '../../../create-character/models/character-sheet-api.model';
import { mapToCharacterSheetView } from '../../../character-sheet/utils/character-sheet-view.mapper';
import { CardBonus } from '../../models/card-action.model';
import { toActionSheet, toActionSources } from './action-sheet.mapper';
import { calculatedBonuses, fixedBonuses } from './standing-bonuses.utils';

/**
 * Every bonus the character's domain cards give at the moment. They come from the cards' actions
 * only: a card's ordinary modifiers repeat some of the same bonuses, and would count them twice.
 */
export function cardBonuses(raw: CharacterSheetResponse): CardBonus[] {
  const { equippedDomainCards } = mapToCharacterSheetView(raw);
  const equipped = equippedDomainCards.flatMap(card => toActionSources(card));
  const sheetWith = (bonuses: readonly CardBonus[]) =>
    toActionSheet(raw, mapToCharacterSheetView(raw, bonuses), bonuses);

  const fixed = fixedBonuses(equipped, sheetWith([]));
  const all = [...fixed, ...calculatedBonuses(equipped, sheetWith(fixed))];
  return all.filter(({ operation, value }) => operation !== 'ADD' || value !== 0);
}
