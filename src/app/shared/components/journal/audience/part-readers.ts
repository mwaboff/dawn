import { GmJournalPage, JournalAudience, JournalPageKind, JournalPlayer } from '../../../models/journal-api.model';
import { forBoth, isFor, isSameAudience, onlyFor } from './audience-changes';
import { audienceWords } from './audience-words';

/** The last answer about who sees a thing may not be true any more: a change is on its way, or was not answered. */
export type Unsure = 'saving' | 'notKnown';
export const UNSURE_WORDS: Record<Unsure, string> = { saving: 'Saving', notKnown: 'Not known' };

/** What a GM is told about who sees a page or a part of it. */
export interface PartSign {
  /** Null if it is not known. */
  readonly readers: JournalAudience | null;
  readonly words: string;
  /** Others see it than see its page. */
  readonly isOwn: boolean;
  readonly unsure?: Unsure;
}

/** The page that something stands on, as far as it decides who sees that. */
export type PageAround = Pick<GmJournalPage, 'kind' | 'audience'>;

/** A sign says who sees a thing only as long as that is sure. While it is saved the frame around a part stays. */
export function signUnless(unsure: Unsure | null, sign: PartSign): PartSign {
  if (!unsure) return sign;
  return { ...(unsure === 'saving' ? sign : { readers: null, isOwn: false }), words: UNSURE_WORDS[unsure], unsure };
}

/** Who sees a part of a page now: `ALL` on a part is everyone who has the page. */
export function partReaders(page: JournalAudience, part: JournalAudience): JournalAudience {
  return forBoth(part, page);
}

/** Of something that goes to whoever gets its page. */
export function sameAsPage(kind: JournalPageKind): string {
  return kind === 'MAP' ? 'Same as the map' : 'Same as the page';
}

/** Who sees a part of a page. If it is only hidden because its page is, the words don't promise that it stays so. */
export function partWords(page: PageAround, part: JournalAudience, players: readonly JournalPlayer[]): string {
  return page.audience.kind === 'GM' && part.kind === 'ALL' ? sameAsPage(page.kind) : audienceWords(partReaders(page.audience, part), players);
}

/** A part for the GM only stays hidden when its hidden page is given to somebody, unlike the parts that follow the page. */
export function partSign(page: PageAround, part: JournalAudience, players: readonly JournalPlayer[]): PartSign {
  const readers = partReaders(page.audience, part);
  const staysHidden = page.audience.kind === 'GM' && part.kind === 'GM';
  return {
    readers,
    words: staysHidden ? 'Always GM only' : partWords(page, part, players),
    isOwn: staysHidden || !isSameAudience(readers, page.audience),
  };
}

/** Who will see a part that is saved with this choice. Players who are given it get the page too, the others need to have it. */
export function readersOnceSaved(page: JournalAudience, chosen: JournalAudience, givenTo: readonly number[] = []): JournalAudience {
  return chosen.kind === 'SOME' ? onlyFor(chosen.userIds.filter(id => givenTo.includes(id) || isFor(page, id))) : partReaders(page, chosen);
}

/** The sign that a part will have once it is saved with this choice. */
export function signOnceSaved(page: PageAround, chosen: JournalAudience, givenTo: readonly number[] | undefined, players: readonly JournalPlayer[]): PartSign {
  if (chosen.kind !== 'SOME') return partSign(page, chosen, players);
  const readers = readersOnceSaved(page.audience, chosen, givenTo);
  return { readers, words: audienceWords(readers, players), isOwn: !isSameAudience(readers, page.audience) };
}
