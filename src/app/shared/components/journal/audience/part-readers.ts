import { JournalAudience, JournalPlayer } from '../../../models/journal-api.model';
import { isSameAudience } from './audience-changes';
import { audienceWords } from './audience-words';

/** What a GM is told about who sees a part of a page. */
export interface PartSign {
  /** Null while it is not known. */
  readonly readers: JournalAudience | null;
  readonly words: string;
  /** Others see it than see its page. */
  readonly isOwn: boolean;
}

export const NOT_KNOWN: PartSign = { readers: null, words: 'Not known', isOwn: false };

/** Who sees a part of a page now: `ALL` on a part is everyone who has the page. */
export function partReaders(page: JournalAudience, part: JournalAudience): JournalAudience {
  if (page.kind === 'SOME' && part.kind === 'SOME') {
    const userIds = part.userIds.filter(id => page.userIds.includes(id));
    return userIds.length > 0 ? { kind: 'SOME', userIds } : { kind: 'GM' };
  }
  return part.kind === 'ALL' || page.kind === 'GM' ? page : part;
}

/** A part for the GM only stays hidden when its hidden page is given to somebody, unlike the parts that follow the page. */
export function partSign(page: JournalAudience, part: JournalAudience, players: readonly JournalPlayer[]): PartSign {
  const readers = partReaders(page, part);
  const staysHidden = page.kind === 'GM' && part.kind === 'GM';
  return {
    readers,
    words: staysHidden ? 'Always GM only' : audienceWords(readers, players),
    isOwn: staysHidden || !isSameAudience(readers, page),
  };
}

/** The same for a part in the editor. Single players whom the GM chose there get the page with it. */
export function signOnceSaved(
  page: JournalAudience, { part, chosen }: { part: JournalAudience; chosen?: JournalAudience }, players: readonly JournalPlayer[],
): PartSign {
  if (chosen?.kind !== 'SOME') return partSign(page, chosen ?? part, players);
  return { readers: chosen, words: audienceWords(chosen, players), isOwn: !isSameAudience(chosen, page) };
}
