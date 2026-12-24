import { afterEach, describe, expect, it, vi } from 'vitest';

import { readServerTime } from './server-time.utils';

describe('readServerTime', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    { zone: 'America/New_York', stored: '2026-12-24T02:30:00.0550619', day: 23 },
    { zone: 'America/Los_Angeles', stored: '2026-12-24T06:10:00', day: 23 },
    { zone: 'Europe/Berlin', stored: '2026-12-23T23:20', day: 24 },
  ])('reads $stored as UTC, which is December $day in $zone', ({ zone, stored, day }) => {
    vi.stubEnv('TZ', zone);
    // Or else the runner ignores the time zone, and this proves nothing.
    expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);

    expect(readServerTime(stored).getDate()).toBe(day);
  });

  it.each(['2026-12-24T02:30:00Z', '2026-12-24T03:30:00+01:00'])('keeps the zone of a time that has one, such as %s', time => {
    expect(readServerTime(time).toISOString()).toBe('2026-12-24T02:30:00.000Z');
  });
});
