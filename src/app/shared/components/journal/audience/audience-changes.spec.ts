import { describe, expect, it } from 'vitest';

import { JournalAudience } from '../../../models/journal-api.model';
import { ALL, GM, some } from '../../../testing/journal-samples';
import { compareReaders, forBoth, isSameAudience, withToggled } from './audience-changes';

const players = [7, 8, 9].map(userId => ({ userId, name: `player ${userId}`, characterNames: [] }));

describe('isSameAudience', () => {
  it('compares names in any order', () => {
    expect(isSameAudience(some(7, 8), some(8, 7))).toBe(true);
    expect(isSameAudience(some(7, 8), some(7))).toBe(false);
    expect(isSameAudience(some(7), ALL)).toBe(false);
    expect(isSameAudience(GM, GM)).toBe(true);
  });
});

describe('forBoth', () => {
  it.each<[JournalAudience, JournalAudience, JournalAudience]>([
    [some(7, 8), some(8, 9), some(8)],
    [some(7), some(8), GM],
    [ALL, some(7), some(7)],
    [some(7), ALL, some(7)],
    [ALL, ALL, ALL],
    [GM, ALL, GM],
    [ALL, GM, GM],
  ])('has those who are in both: %j, %j', (one, other, both) => {
    expect(forBoth(one, other)).toEqual(both);
  });
});

describe('withToggled', () => {
  it.each<[string, JournalAudience, JournalAudience, number, JournalAudience]>([
    ['names the first player', GM, GM, 7, some(7)],
    ['adds another', some(7), some(7), 8, some(7, 8)],
    ['takes one off', some(7, 8), some(7, 8), 7, some(8)],
    ['is for the GM only once nobody is left', some(7), some(7), 7, GM],
    ['names all others when one of everyone goes', ALL, ALL, 8, some(7, 9)],
    ['drops a name that has never seen it, for lack of the page', some(7, 9), some(7), 8, some(7, 8)],
    ['keeps a name that is no player', some(3, 7), some(3, 7), 8, some(7, 8, 3)],
    ['keeps it also when the last player goes', some(3, 7), some(3, 7), 7, some(3)],
  ])('%s', (_, stored, readers, userId, expected) => {
    expect(withToggled(stored, readers, players, userId)).toEqual(expected);
  });
});

describe('compareReaders', () => {
  it.each<[string, JournalAudience, JournalAudience, JournalAudience, JournalAudience]>([
    ['nothing', some(7), some(7), GM, GM],
    ['given to one', GM, some(7), some(7), GM],
    ['given to everyone', some(7), ALL, ALL, GM],
    ['given to everyone who joins later, too', some(7, 8, 9), ALL, ALL, GM],
    ['taken from one of everyone', ALL, some(7, 9), GM, some(8)],
    ['taken from the last', some(7), GM, GM, ALL],
    ['taken from everyone', ALL, GM, GM, ALL],
    ['given to one and taken from another', some(7), some(8), some(8), some(7)],
    ['only somebody who is no player', GM, some(3), GM, GM],
  ])('tells: %s', (_, before, now, gained, lost) => {
    expect(compareReaders(before, now, players)).toEqual({ gained, lost });
  });

  it('knows everyone also before anybody has joined', () => {
    expect(compareReaders(GM, ALL, []).gained).toEqual(ALL);
    expect(compareReaders(ALL, GM, []).lost).toEqual(ALL);
  });
});
