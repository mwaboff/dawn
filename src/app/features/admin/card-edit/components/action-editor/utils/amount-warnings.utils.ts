import { modifierPerDie, readAmountText } from '../../../../../character-sheet-beta/utils/actions/amount-text.utils';

const FRACTION = /\b(half|third|quarter|twice|double|triple)\b|\b\d+\/\d+\b/i;

/**
 * The sheet reads which number a text refers to, but not a part or multiple of it: "half your
 * Agility" counts as all of it. Wording it doesn't know is harmless, because it asks the player.
 */
export function amountWarning(text: unknown): string | null {
  const [fraction] = FRACTION.exec(String(text)) ?? [];
  const { kind } = readAmountText(String(text));
  return fraction && kind !== 'any' && kind !== 'dice'
    ? `The sheet can't work out "${fraction}", so it goes by the full number.`
    : null;
}

export function bonusWarning(text: unknown): string | null {
  return text && modifierPerDie(String(text)) === 0
    ? 'The sheet adds nothing for this. Start with a number and an x, such as "2 x the tokens spent".'
    : null;
}
