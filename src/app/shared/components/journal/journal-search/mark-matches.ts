export interface MarkedText {
  readonly text: string;
  readonly isMatch: boolean;
}

/** A snippet has two lines. In the narrow list a word further in than this would be below them. */
const MAX_LEAD = 24;
const KEPT_LEAD = 16;

/** Splits a text where the words stand, found as `core` finds them: also inside a word, case and accents aside. */
export function markMatches(text: string, query: string): MarkedText[] {
  const composed = text.normalize('NFC');
  const haystack = comparable(composed);
  const isMatch = new Array<boolean>(composed.length).fill(false);
  for (const word of comparable(query.normalize('NFC')).split(/\s+/).filter(Boolean)) {
    for (let at = haystack.indexOf(word); at >= 0; at = haystack.indexOf(word, at + 1)) {
      isMatch.fill(true, at, at + word.length);
    }
  }

  const parts: MarkedText[] = [];
  let from = 0;
  for (let at = 1; at <= composed.length; at++) {
    if (at < composed.length && isMatch[at] === isMatch[from]) continue;
    parts.push({ text: composed.slice(from, at), isMatch: isMatch[from] });
    from = at;
  }
  return parts;
}

/** Cuts the start off a marked snippet, so that the first word it was found by is on screen. */
export function startNearMatch(parts: MarkedText[]): MarkedText[] {
  const [lead, match] = parts;
  if (!match || lead.isMatch || lead.text.length <= MAX_LEAD) return parts;
  const tail = lead.text.slice(-KEPT_LEAD);
  return [{ text: `…${tail.slice(tail.indexOf(' ') + 1)}`, isMatch: false }, ...parts.slice(1)];
}

/** Lower case without accents, one unit for each of the text, so that a place in one is the same in the other. */
function comparable(text: string): string {
  return Array.from({ length: text.length }, (_, at) => {
    const [base, mark] = text[at].normalize('NFD');
    const plain = mark && /\p{Mn}/u.test(mark) ? base : text[at];
    const lower = plain.toLowerCase();
    return lower.length === 1 ? lower : plain;
  }).join('');
}
