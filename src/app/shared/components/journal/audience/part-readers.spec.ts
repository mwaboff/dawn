import { describe, expect, it } from 'vitest';

import { JournalAudience } from '../../../models/journal-api.model';
import { partReaders } from './part-readers';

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
