import { describe, expect, it } from 'vitest';

import { audienceWords } from './audience-words';

const players = [
  { userId: 1, name: 'sam', characterNames: ['Tam Reed'] },
  { userId: 2, name: 'ada', characterNames: ['Nim Ashe'] },
  { userId: 3, name: 'kim', characterNames: [] },
];
const some = (...userIds: number[]) => ({ kind: 'SOME' as const, userIds });

describe('audienceWords', () => {
  it('has one word each for the GM alone and for everyone', () => {
    expect(audienceWords({ kind: 'GM' }, players)).toBe('GM only');
    expect(audienceWords({ kind: 'ALL' }, players)).toBe('Everyone');
  });

  it('names one or two characters, a player without one by name, and counts from three on', () => {
    expect(audienceWords(some(1), players)).toBe('Tam Reed');
    expect(audienceWords(some(2, 3), players)).toBe('Nim Ashe, kim');
    expect(audienceWords(some(1, 2, 3), players)).toBe('3 characters');
  });

  it('counts nobody who is no longer a player', () => {
    expect(audienceWords(some(9), players)).toBe('GM only');
  });
});
