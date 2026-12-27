import { describe, expect, it } from 'vitest';

import { JournalAudience } from '../../../models/journal-api.model';
import { partReaders, partSign, readersOnceSaved, signUnless } from './part-readers';

const GM: JournalAudience = { kind: 'GM' };
const ALL: JournalAudience = { kind: 'ALL' };
const some = (...userIds: number[]): JournalAudience => ({ kind: 'SOME', userIds });

describe('partReaders', () => {
  it.each<[string, JournalAudience, JournalAudience, JournalAudience]>([
    ['follows a hidden page', GM, ALL, GM],
    ['follows a page for everyone', ALL, ALL, ALL],
    ['follows a page for some', some(7, 8), ALL, some(7, 8)],
    ['stays hidden on a page for everyone', ALL, GM, GM],
    ['is for some on a page for everyone', ALL, some(7), some(7)],
    ['reaches nobody without the page', GM, some(7), GM],
    ['reaches those who have both', some(7, 8), some(8, 9), some(8)],
    ['reaches nobody if none has both', some(7), some(8), GM],
  ])('%s', (_, page, part, readers) => {
    expect(partReaders(page, part)).toEqual(readers);
  });
});

describe('partSign', () => {
  const players = [{ userId: 7, name: 'sam', characterNames: ['Tam Reed'] }, { userId: 8, name: 'ada', characterNames: ['Nim Ashe'] }];

  it.each<[string, JournalAudience, JournalAudience, string, boolean]>([
    ['follows a hidden page', GM, ALL, 'GM only', false],
    ['stays hidden with or without the page', GM, GM, 'Always GM only', true],
    ['is hidden on a page for everyone', ALL, GM, 'GM only', true],
    ['is for one on a page for everyone', ALL, some(7), 'Tam Reed', true],
    ['has the same readers as the page', some(7), some(7), 'Tam Reed', false],
    ['names somebody without the page', some(8), some(7), 'GM only', true],
  ])('says of a part that %s', (_, page, part, words, isOwn) => {
    expect(partSign(page, part, players)).toMatchObject({ words, isOwn });
  });

  it('counts the page in that a choice in the editor brings along', () => {
    expect(readersOnceSaved(GM, some(7, 8), [7])).toEqual(some(7));
    expect(readersOnceSaved(some(8), some(7, 8))).toEqual(some(8));
    expect(readersOnceSaved(some(8), ALL)).toEqual(some(8));
    expect(readersOnceSaved(ALL, GM)).toEqual(GM);
  });

  it('claims nothing while that is not sure', () => {
    const sign = partSign(ALL, GM, players);

    expect(signUnless(null, sign)).toBe(sign);
    expect(signUnless('saving', sign)).toMatchObject({ words: 'Saving', isOwn: true });
    expect(signUnless('notKnown', sign)).toMatchObject({ words: 'Not known', readers: null, isOwn: false });
  });
});
