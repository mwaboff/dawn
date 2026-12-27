import { GmJournalPageSummary, JournalAudience, JournalPageRef, JournalPlayer } from '../../../models/journal-api.model';
import { joinNames } from '../../../utils/text.utils';
import { pageLinksIn } from '../markdown/journal-textarea/markdown-edits';
import { quoted } from '../quoted';
import { EVERYONE, isFor, onlyFor, playersIn } from './audience-changes';
import { readersInSentence } from './audience-words';

/** The rest is counted. */
const MAX_NAMED = 3;

export interface ReadText {
  readonly text: string;
  readonly readers: JournalAudience;
}

/**
 * What the words of links give away: the readers of a text can read them, also if they don't have the page the
 * link leads to. One sentence for each group of readers.
 *
 * @param where follows the words: "in it", "here"
 */
export function closedLinkWarnings(
  texts: readonly ReadText[], pages: readonly GmJournalPageSummary[], players: readonly JournalPlayer[], where: string,
): string[] {
  const links = texts.flatMap(({ text, readers }) => pageLinksIn(text).map(({ words, pageId }) => ({ pageId, words: words.replace(/\\(.)/g, '$1').trim(), readers })));
  return closedLinksByReaders(links, pages, players)
    .map(({ who, names, count }) => `${who} can read ${names} ${where}, but can’t open ${count > 1 ? 'those pages' : 'that page'}.`);
}

/** The same for pins. They show nothing of a page that their reader doesn't have. */
export function closedPinWarnings(
  pins: readonly { readonly link?: JournalPageRef; readonly readers: JournalAudience }[], pages: readonly GmJournalPageSummary[], players: readonly JournalPlayer[],
): string[] {
  const links = pins.flatMap(({ link, readers }) => (link ? [{ pageId: link.id, words: link.title, readers }] : []));
  return closedLinksByReaders(links, pages, players)
    .map(({ who, names }) => `${who === 'Everyone' ? 'Players' : who} can’t open ${names} from the map.`);
}

/** For a pin on a map that not everyone has. */
export const OPENS_MAP = 'Whoever gets this pin gets the map too, but not its other pins.';

/** Those who don't have the pages, and the first few of the links that lead them there. */
function closedLinksByReaders(
  links: readonly { readonly pageId: string; readonly words: string; readonly readers: JournalAudience }[], pages: readonly GmJournalPageSummary[], players: readonly JournalPlayer[],
): { who: string; names: string; count: number }[] {
  const wordsByReaders = new Map<string, Map<string, string>>();
  for (const { words, pageId, readers } of links) {
    const page = pages.find(({ id }) => id === pageId);
    const without = page ? readersWithout(page.audience, readers, players) : null;
    if (!without || without.kind === 'GM') continue;
    const who = readersInSentence(without, players);
    const known = wordsByReaders.get(who) ?? new Map<string, string>();
    wordsByReaders.set(who, known.set(pageId, quoted(words)));
  }
  return [...wordsByReaders].map(([who, words]) => {
    const all = [...words.values()];
    const named = all.length > MAX_NAMED ? [...all.slice(0, MAX_NAMED), `${all.length - MAX_NAMED} more`] : all;
    return { who, names: joinNames(named), count: all.length };
  });
}

/** Whether a text has a link that somebody who reads it might not be able to follow. */
export function hasClosedLinks(texts: readonly ReadText[], pages: readonly GmJournalPageSummary[]): boolean {
  return texts.some(({ text }) => pageLinksIn(text).some(({ pageId }) => pages.some(({ id, audience }) => id === pageId && audience.kind !== 'ALL')));
}

/** Those of the readers who don't have a page. */
function readersWithout(page: JournalAudience, readers: JournalAudience, players: readonly JournalPlayer[]): JournalAudience {
  if (page.kind === 'GM' && readers.kind === 'ALL') return EVERYONE;
  return onlyFor(playersIn(readers, players).filter(id => !isFor(page, id)));
}
