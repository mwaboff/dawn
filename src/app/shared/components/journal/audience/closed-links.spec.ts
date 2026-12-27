import { describe, expect, it } from 'vitest';

import { JournalAudience } from '../../../models/journal-api.model';
import { journalEntry } from '../../../testing/journal-samples';
import { pageLink } from '../markdown/journal-textarea/markdown-edits';
import { closedLinkWarnings, closedPinWarnings } from './closed-links';

const GM: JournalAudience = { kind: 'GM' };
const ALL: JournalAudience = { kind: 'ALL' };
const some = (...userIds: number[]): JournalAudience => ({ kind: 'SOME', userIds });
const players = [
  { userId: 7, name: 'sam', characterNames: ['Tam Reed'] },
  { userId: 8, name: 'ada', characterNames: ['Nim Ashe'] },
];

describe('closedLinkWarnings', () => {
  const pages = [
    { ...journalEntry('hidden'), audience: GM },
    { ...journalEntry('open'), audience: ALL },
    { ...journalEntry('sams'), audience: some(7) },
  ];
  const warn = (text: string, readers: JournalAudience) => closedLinkWarnings([{ text, readers }], pages, players, 'in it');

  it('says who can read the words of a link but not open its page', () => {
    expect(warn('See [the bell](page:hidden).', ALL)).toEqual(['Everyone can read “the bell” in it, but can’t open that page.']);
    expect(warn('See [the bell](page:sams).', ALL)).toEqual(['Nim Ashe can read “the bell” in it, but can’t open that page.']);
    expect(warn('See [the bell](page:hidden).', some(7))).toEqual(['Tam Reed can read “the bell” in it, but can’t open that page.']);
  });

  it('says nothing where nothing is given away', () => {
    expect(warn('See [the bell](page:hidden).', GM)).toEqual([]);
    expect(warn('See [the inn](page:open) and [him](page:sams), [gone](page:deleted), [web](https://a.test).', some(7))).toEqual([]);
  });

  it('makes one sentence for the same readers, and counts the rest of a long list', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map(id => ({ ...journalEntry(id), audience: GM }));
    const text = many.map(({ id }) => `[link ${id}](page:${id})`).join(' ');

    expect(closedLinkWarnings([{ text, readers: ALL }], many, players, 'here'))
      .toEqual(['Everyone can read “link a”, “link b”, “link c” and 2 more here, but can’t open those pages.']);
  });

  it('finds a link whose words have brackets', () => {
    const link = pageLink({ id: 'hidden', title: 'Silas [dead]' });

    expect(link).toContain('\\[');
    expect(warn(link, ALL)).toEqual(['Everyone can read “Silas [dead]” in it, but can’t open that page.']);
  });

  it('names a page once, however often it is linked', () => {
    expect(warn('[A bell](page:hidden), [the bell](page:hidden "x")', some(8))).toEqual(['Nim Ashe can read “the bell” in it, but can’t open that page.']);
  });
});

describe('closedPinWarnings', () => {
  const pages = [{ ...journalEntry('hidden'), audience: GM }, { ...journalEntry('open'), audience: ALL }];
  const link = (id: string, title: string) => ({ id, kind: 'PLACE' as const, title });
  const warn = (id: string, readers: JournalAudience) => closedPinWarnings([{ link: link(id, 'The bell'), readers }, { readers }], pages, players);

  it('says who has a pin but not the page it leads to', () => {
    expect(warn('hidden', ALL)).toEqual(['Players can’t open “The bell” from the map.']);
    expect(warn('hidden', some(7))).toEqual(['Tam Reed can’t open “The bell” from the map.']);
  });

  it('says nothing where the page is open or nobody has the pin', () => {
    expect(warn('open', ALL)).toEqual([]);
    expect(warn('hidden', GM)).toEqual([]);
  });
});
