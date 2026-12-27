import { quoted } from '../../quoted';
import { pageLinksIn } from './markdown-edits';
import { PageNames, bracketsIn } from './short-links';

/** The next one comes when one of these is put right. */
const MAX_NOTES = 3;

/** Double brackets on one line, whatever is in them. With an address behind them they are a link of another kind. */
const BRACKETS = /(!?)(?<!\\)\[\[([^[\]\n]+(?=\]\])|(?:(?!\[\[)[^\n])*?(?=\]\](?!\])))\]\](?!\()/g;

/**
 * One sentence for each `[[…]]` in a text box that isn't a link. One with a backslash before it is meant as text.
 *
 * @param caret where somebody is writing: what stands there may not be finished
 */
export function notLinkNotes(boxText: string, caret: number | null, names: PageNames): string[] {
  const notes = Array.from(withoutLinks(boxText, names).matchAll(BRACKETS))
    .filter(({ index, 0: written, 2: name }) => name.trim() && (caret === null || caret < index || caret > index + written.length))
    .map(([written, before, name]) => `${quoted(written)} isn’t a link: ${reasonFor(name, before === '!', names)}.`);
  return [...new Set(notes)].slice(0, MAX_NOTES);
}

/** With line breaks in their place, so that everything else stands where it did. */
function withoutLinks(boxText: string, names: PageNames): string {
  const links = [...bracketsIn(boxText, names).filter(({ isLink }) => isLink), ...pageLinksIn(boxText)].sort((a, b) => a.from - b.from);
  let rest = '';
  for (const { from, to } of links) rest += boxText.slice(rest.length, from) + '\n'.repeat(to - from);
  return rest + boxText.slice(rest.length);
}

function reasonFor(name: string, isAfterBang: boolean, names: PageNames): string {
  if (/[[\]]/.test(name)) return 'it has brackets inside';
  if (name.includes('\\')) return 'it has a backslash inside';
  if (isAfterBang && names.meant(name)) return 'there is a “!” before it';
  const { length } = names.named(name);
  if (length === 0) return 'no page has that name';
  return `${length === 2 ? 'two' : length} pages have that name`;
}
