import { describe, expect, it } from 'vitest';

import { isForgotten, toDay } from './session-days';

describe('The day of a session', () => {
  const at = (hour: number) => new Date(2026, 0, 9, hour).getTime();
  const running = (date: string) => ({ number: 6, date, running: true });

  it('is the one where the user is', () => {
    expect(toDay(new Date(2026, 0, 8, 23, 59))).toBe('2026-01-08');
  });

  it('is still tonight past midnight, and forgotten after that', () => {
    expect(isForgotten(running('2026-01-08'), at(2))).toBe(false);
    expect(isForgotten(running('2026-01-07'), at(2))).toBe(true);
  });

  it('is not forgotten once it has ended, or if nobody knows its day', () => {
    expect(isForgotten({ ...running('2026-01-01'), running: false }, at(2))).toBe(false);
    expect(isForgotten({ number: 6, running: true }, at(2))).toBe(false);
  });
});
