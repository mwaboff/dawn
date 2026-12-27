import { partReaders } from '../components/journal/audience/part-readers';
import { GmJournalPage, JournalAudience, JournalIndex, JournalPage, JournalPageSummary } from '../models/journal-api.model';

export const GM: JournalAudience = { kind: 'GM' };
export const ALL: JournalAudience = { kind: 'ALL' };
export const some = (...userIds: number[]): JournalAudience => ({ kind: 'SOME', userIds });

export function journalEntry(id: string, overrides: Partial<JournalPageSummary> = {}): JournalPageSummary {
  return { id, kind: 'PERSON', title: `Title of ${id}`, ...overrides };
}

export function journalIndex(pages: JournalPageSummary[], overrides: Partial<JournalIndex> = {}): JournalIndex {
  return { campaignName: 'The Long Road', revision: 'r1', pages, characters: [], news: [], ...overrides };
}

export function journalPage(id: string, overrides: Partial<JournalPage> = {}): JournalPage {
  return {
    ...journalEntry(id),
    forYou: false,
    parts: [{ id: `part-of-${id}`, text: `Text of ${id}`, forYou: false }],
    lines: [],
    pins: [],
    mentionedIn: [],
    ...overrides,
  };
}

/** As the server says it: who really reads a page and its parts. */
export function readersOf({ audience, parts }: Pick<GmJournalPage, 'audience' | 'parts'>): string {
  if (audience.kind === 'GM') return 'GM';
  const readers = parts.map(part => ({ id: part.id, audience: partReaders(audience, part.audience) })).filter(part => part.audience.kind !== 'GM');
  return JSON.stringify([audience, readers]);
}

/** As the server says it: who really reads one line or pin of a page. */
export function thingReadersOf(page: Pick<GmJournalPage, 'audience'>, thing: { audience: JournalAudience }): string {
  const readers = partReaders(page.audience, thing.audience);
  return readers.kind === 'GM' ? 'GM' : JSON.stringify(readers);
}

export function gmJournalPage(id: string, overrides: Partial<GmJournalPage> = {}): GmJournalPage {
  const page: GmJournalPage = {
    ...journalEntry(id),
    version: 1,
    audience: { kind: 'GM' },
    parts: [{ id: `part-of-${id}`, text: `Text of ${id}`, audience: { kind: 'ALL' } }],
    lines: [],
    pins: [],
    mentionedIn: [],
    readers: '',
    ...overrides,
  };
  return { ...page, readers: readersOf(page) };
}
