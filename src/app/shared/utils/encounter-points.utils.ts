import { EncounterResponse } from '../models/encounter-api.model';

/**
 * What an encounter costs out of its budget, short ("9/14 pts") or in words. While no number of players is
 * saved there is no budget to compare with: the server's one is for a party that nobody chose.
 */
export function pointsText(
  { partySize, spentBattlePoints, suggestedBattlePoints }: EncounterResponse, form: 'short' | 'long' = 'short',
): string {
  const unit = form === 'short' ? 'pts' : 'points';
  if (partySize == null) return `${spentBattlePoints} ${unit}, players not set`;
  return form === 'short'
    ? `${spentBattlePoints}/${suggestedBattlePoints} ${unit}`
    : `${spentBattlePoints} of ${suggestedBattlePoints} ${unit}`;
}
