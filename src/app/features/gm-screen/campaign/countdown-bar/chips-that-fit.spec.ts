import { describe, expect, it } from 'vitest';

import { chipsThatFit } from './chips-that-fit';

describe('chipsThatFit', () => {
  it.each([
    { row: 538, chips: [150, 150, 150], fits: 3, when: 'all of them fit exactly' },
    { row: 537, chips: [150, 150, 150], fits: 2, when: 'one pixel is missing, so "more" needs room as well' },
    { row: 538, chips: [105, 105, 105, 105], fits: 4, when: 'the names are short' },
    { row: 538, chips: [150, 150, 90, 90], fits: 2, when: 'the third fits only without "more"' },
    { row: 288, chips: [150, 150, 150], fits: 0, when: 'the screen is a small phone' },
    { row: Infinity, chips: [150, 150], fits: 2, when: 'the width is not known' },
    { row: 300, chips: [], fits: 0, when: 'there are none' },
  ])('shows $fits of $chips in $row px when $when', ({ row, chips, fits }) => {
    expect(chipsThatFit(row, chips)).toBe(fits);
  });
});
