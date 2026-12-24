import { describe, expect, it } from 'vitest';

import { PartyNumbers } from './party-numbers';
import { CHANGE_SHOWN_MS, RecentChange, changeText, followChange } from './recent-change';

const start: PartyNumbers = { level: 3, hpLeft: 5, stressLeft: 4, armorLeft: 3, hope: 2, hopeMax: 6, evasion: 11, thresholds: '8 / 16' };

/** Loads one sheet after another, each at its time, and gives what the card remembers then. */
function loads(...steps: [at: number, numbers: Partial<PartyNumbers>][]): RecentChange {
  let numbers = start;
  let change = followChange(null, numbers, 0);
  for (const [at, next] of steps) {
    numbers = { ...numbers, ...next };
    change = followChange(change, numbers, at);
  }
  return change;
}

describe('recent change', () => {
  it('says nothing about the first load', () => {
    expect(changeText(followChange(null, start, 1_000), 1_000)).toBe('');
  });

  it('says what one value is and was, for half a minute', () => {
    const change = loads([1_000, { hpLeft: 4 }]);

    expect(changeText(change, 1_000)).toBe('HP 4 left, was 5');
    expect(changeText(change, 1_000 + CHANGE_SHOWN_MS - 1)).toBe('HP 4 left, was 5');
    expect(changeText(change, 1_000 + CHANGE_SHOWN_MS)).toBe('');
  });

  it('reads quick changes as one, from the first value to the last', () => {
    const change = loads([1_000, { hpLeft: 4 }], [3_000, { hpLeft: 3 }], [20_000, { hpLeft: 2 }]);

    expect(changeText(change, 45_000)).toBe('HP 2 left, was 5');
  });

  it('starts again after the message has gone', () => {
    const change = loads([1_000, { hpLeft: 4 }], [60_000, { hpLeft: 3 }]);

    expect(changeText(change, 60_000)).toBe('HP 3 left, was 4');
  });

  it('keeps the message and its time through a save that changes nothing', () => {
    const change = loads([1_000, { hpLeft: 4 }], [20_000, {}]);

    expect(changeText(change, 20_000)).toBe('HP 4 left, was 5');
    expect(changeText(change, 1_000 + CHANGE_SHOWN_MS)).toBe('');
  });

  it('says nothing about a mark that was taken back', () => {
    expect(changeText(loads([1_000, { hpLeft: 4 }], [3_000, { hpLeft: 5 }]), 3_000)).toBe('');
  });

  it('lists what several values were, and counts the rest', () => {
    const two = loads([1_000, { hpLeft: 4, stressLeft: 3 }]);
    const four = loads([1_000, { hpLeft: 4, stressLeft: 3, armorLeft: 2, evasion: 12 }]);

    expect(changeText(two, 1_000)).toBe('HP was 5, Stress was 4');
    expect(changeText(four, 1_000)).toBe('HP was 5, Stress was 4, +2');
  });

  it('names Hope, Evasion and thresholds', () => {
    expect(changeText(loads([1_000, { hope: 3 }]), 1_000)).toBe('Hope 3, was 2');
    expect(changeText(loads([1_000, { evasion: 9 }]), 1_000)).toBe('Evasion 9, was 11');
    expect(changeText(loads([1_000, { thresholds: '10 / 20' }]), 1_000)).toBe('Thresholds 10 / 20, was 8 / 16');
  });

  it('says a level up as that, whatever else it moved', () => {
    const change = loads([1_000, { level: 4, hpLeft: 6, thresholds: '9 / 17' }]);

    expect(changeText(change, 1_000)).toBe('Level 4, was 3');
  });
});
