import { GmJournalPage, JournalIndex, JournalPage, JournalPageSummary } from '../models/journal-api.model';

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

export function gmJournalPage(id: string, overrides: Partial<GmJournalPage> = {}): GmJournalPage {
  return {
    ...journalEntry(id),
    version: 1,
    audience: { kind: 'GM' },
    parts: [{ id: `part-of-${id}`, text: `Text of ${id}`, audience: { kind: 'ALL' } }],
    lines: [],
    pins: [],
    mentionedIn: [],
    ...overrides,
  };
}
