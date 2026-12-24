import { describe, expect, it } from 'vitest';

import { chipsThatFit } from './chips-that-fit';

describe('chipsThatFit', () => {
  it.each([
    { width: 568, count: 3, fits: 3, when: 'all of them fit exactly' },
    { width: 567, count: 3, fits: 2, when: 'one pixel is missing, so "more" needs room as well' },
    { width: 568, count: 10, fits: 2, when: 'there are many' },
    { width: 1160, count: 10, fits: 5, when: 'the window is wide' },
    { width: 320, count: 3, fits: 0, when: 'the screen is a small phone' },
    { width: 0, count: 3, fits: 0, when: 'there is no room at all' },
    { width: 300, count: 0, fits: 0, when: 'there are none' },
  ])('shows $fits of $count in $width px when $when', ({ width, count, fits }) => {
    expect(chipsThatFit(width, count)).toBe(fits);
  });
});
