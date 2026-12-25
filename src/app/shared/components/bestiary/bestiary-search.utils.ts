import { AdversaryData } from '../adversary-card/adversary-card.model';
import { titleCase } from '../../utils/text.utils';

/** 0 is the name, 1 a short fact such as the weapon or a feature's name, 2 somewhere in a text. */
type Rank = 0 | 1 | 2;

export interface SearchField {
  rank: Rank;
  text: string;
  lowerCase: string;
  /** What to say when a word is found here; nothing for what the row shows anyway. */
  foundIn?: (at: number) => string;
}

export interface SearchMatch {
  rank: Rank;
  foundIn?: string;
}

const EXCERPT_BEFORE = 20;
const EXCERPT_AFTER = 50;

/** Everything a search looks through, the closest to what a GM means first. */
export function searchFields(adversary: AdversaryData): SearchField[] {
  const { name, adversaryType, attackRange, weaponName, features = [], motivesAndTactics, description } = adversary;
  const fact = (text: string) => field(1, text, () => text);
  const prose = (text: string, label = '') => field(2, text, at => label + excerpt(text, at));

  return [
    field(0, name),
    field(1, titleCase(adversaryType)),
    field(1, titleCase(attackRange)),
    fact(weaponName ?? ''),
    ...features.map(feature => fact(feature.name)),
    ...features.map(feature => prose(feature.description, `${feature.name}: `)),
    prose(description ?? ''),
    prose(motivesAndTactics ?? ''),
  ];
}

/** Every word has to be somewhere. The match is as close as its furthest word. */
export function matchSearch(fields: readonly SearchField[], words: readonly string[]): SearchMatch | null {
  let rank: Rank = 0;
  const places = new Set<string>();
  for (const word of words) {
    const found = fields.find(({ lowerCase }) => lowerCase.includes(word));
    if (!found) return null;
    if (found.rank > rank) rank = found.rank;
    if (found.foundIn) places.add(found.foundIn(found.lowerCase.indexOf(word)));
  }
  return { rank, foundIn: places.size ? [...places].join(', ') : undefined };
}

function field(rank: Rank, text: string, foundIn?: (at: number) => string): SearchField {
  return { rank, text, lowerCase: text.toLowerCase(), foundIn };
}

/** The words around a place in a text. */
function excerpt(text: string, at: number): string {
  const start = at <= EXCERPT_BEFORE ? 0 : text.indexOf(' ', at - EXCERPT_BEFORE) + 1;
  const end = at + EXCERPT_AFTER >= text.length ? text.length : text.lastIndexOf(' ', at + EXCERPT_AFTER);
  const from = Math.min(start, at);
  return `${from ? '…' : ''}${text.slice(from, Math.max(end, at + 1))}${end < text.length ? '…' : ''}`;
}
