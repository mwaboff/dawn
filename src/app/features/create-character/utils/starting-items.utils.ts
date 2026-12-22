/** An item a new character owns before its catalogue record is known. */
export interface StartingItem {
  name: string;
  isConsumable: boolean;
  description?: string;
}

/** Carried by every new character, whatever its class. */
export const STANDARD_STARTING_ITEMS: readonly StartingItem[] = [
  { name: 'Torch', isConsumable: false },
  { name: '50 feet of rope', isConsumable: false },
  { name: 'Basic supplies', isConsumable: false },
];

export const STARTING_POTIONS: readonly StartingItem[] = [
  { name: 'Minor Health Potion', isConsumable: true, description: 'Clear 1d4 Hit Points.' },
  { name: 'Minor Stamina Potion', isConsumable: true, description: 'Clear 1d4 Stress.' },
];

/** A comma that starts another item ("a lute, a flute") rather than sitting inside one. */
const LIST_COMMA = /,\s+(?:an?|the|some)\s/i;
const STARTS_WITH_ARTICLE = /^(?:an?|the|some)\s/i;

/**
 * The items a class lets its player choose between, from the class's free text ("A or B"). Text
 * that is not clearly a pair, as homebrew may have, is offered whole as a single option: a longer
 * list cannot be told apart reliably from one item described with commas.
 */
export function splitClassItems(text: string | null | undefined): string[] {
  const trimmed = text?.trim().replace(/\.$/, '').replace(/^either\s+/i, '');
  if (!trimmed) return [];

  const options = splitPair(trimmed) ?? [trimmed];
  return options.map(option => option.charAt(0).toUpperCase() + option.slice(1));
}

function splitPair(text: string): [string, string] | null {
  const parts = text.split(/\s+or\s+/i);
  if (parts.length !== 2) return null;

  const first = parts[0].replace(/,$/, '');
  const [, second] = parts;
  const hasSerialComma = first !== parts[0] && first.includes(',');
  const mayContinueList = first.includes(',') && !STARTS_WITH_ARTICLE.test(second);
  if (hasSerialComma || mayContinueList || LIST_COMMA.test(first) || LIST_COMMA.test(second)) return null;

  return [first, second];
}

/** A class item is only required when the class offers a real choice between two. */
export function areStartingItemsChosen(
  potion: StartingItem | null,
  classItem: string | null,
  classItemOptions: readonly string[],
): boolean {
  return potion !== null && (classItem !== null || classItemOptions.length < 2);
}

export function collectStartingItems(potion: StartingItem | null, classItem: string | null): StartingItem[] {
  return [
    ...STANDARD_STARTING_ITEMS,
    ...(potion ? [potion] : []),
    ...(classItem ? [{ name: classItem, isConsumable: false }] : []),
  ];
}
