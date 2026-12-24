import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { injectNow, shortTime } from './data-age';

describe('data age', () => {
  afterEach(() => vi.useRealTimers());

  it('ticks every second until whoever asked is gone', () => {
    vi.useFakeTimers({ now: 1_000 });
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const now = runInInjectionContext(injector, () => injectNow());

    vi.advanceTimersByTime(2_000);
    expect(now()).toBe(3_000);

    injector.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('counts in seconds, then minutes, then hours', () => {
    expect([900, 59_999, 60_000, 3_600_000].map(shortTime)).toEqual(['0 s', '59 s', '1 min', '1 h']);
  });
});
