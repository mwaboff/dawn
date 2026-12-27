import { GmJournalPageSummary, JournalAudience, JournalPlayer } from '../../../models/journal-api.model';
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
  const wordsByReaders = new Map<string, Map<string, string>>();
  for (const { text, readers } of texts) {
    for (const { words, pageId } of pageLinksIn(text)) {
      const page = pages.find(({ id }) => id === pageId);
      const without = page ? readersWithout(page.audience, readers, players) : null;
      if (!without || without.kind === 'GM') continue;
      const who = readersInSentence(without, players);
      const known = wordsByReaders.get(who) ?? new Map<string, string>();
      wordsByReaders.set(who, known.set(pageId, quoted(words.replace(/\\(.)/g, '$1').trim())));
    }
  }
  return [...wordsByReaders].map(([who, words]) => {
    const all = [...words.values()];
    const named = all.length > MAX_NAMED ? [...all.slice(0, MAX_NAMED), `${all.length - MAX_NAMED} more`] : all;
    return `${who} can read ${joinNames(named)} ${where}, but can’t open ${all.length > 1 ? 'those pages' : 'that page'}.`;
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
