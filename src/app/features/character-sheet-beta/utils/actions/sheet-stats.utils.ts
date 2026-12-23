import { FeatureActionResponse } from '../../../../shared/models/feature-action-api.model';
import { SourcedModifier } from '../../../character-sheet/utils/modifier-calculator.utils';

/**
 * The stats that `mapToCharacterSheetView` works out with the character's bonuses. A stat added there
 * must be added here too, or cards' bonuses to it are dropped.
 */
const SHEET_STATS: ReadonlySet<string> = new Set([
  'AGILITY',
  'STRENGTH',
  'FINESSE',
  'INSTINCT',
  'PRESENCE',
  'KNOWLEDGE',
  'EVASION',
  'PROFICIENCY',
  'ARMOR_SCORE',
  'HIT_POINT_MAX',
  'STRESS_MAX',
  'HOPE_MAX',
  'MAJOR_DAMAGE_THRESHOLD',
  'SEVERE_DAMAGE_THRESHOLD',
]);

/**
 * Whether the sheet counts a card's bonus on its own. Advantage isn't one of them, because it is a
 * tag on the action rather than a number. Any other bonus is left to the player.
 */
export function countsOnSheet(
  { target, operation }: Pick<SourcedModifier, 'target' | 'operation'>,
  { actionType }: Pick<FeatureActionResponse, 'actionType'>,
): boolean {
  switch (target) {
    // The dice tray lists every bonus to a roll and adds them up.
    case 'ATTACK_ROLL':
    case 'DAMAGE_ROLL':
      return operation === 'ADD';
    // Only a one-time choice asks which Experience to raise.
    case 'BONUS_EXPERIENCE_MODIFIER':
      return actionType === 'ONE_TIME_CHOICE';
    default:
      return SHEET_STATS.has(target);
  }
}
