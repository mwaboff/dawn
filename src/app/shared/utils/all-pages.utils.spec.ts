import { lastValueFrom, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { loadAllPages } from './all-pages.utils';

describe('loadAllPages', () => {
  it.each([[0, [0]], [1, [0]], [3, [0, 1, 2]]])('loads all of %d pages, in order', async (totalPages, expected) => {
    const pages = await lastValueFrom(loadAllPages(page => of({ page, totalPages })));

    expect(pages.map(({ page }) => page)).toEqual(expected);
  });

  it('fails when one page fails, rather than leaving it out', async () => {
    const loadPage = vi.fn((page: number) => (page === 1 ? throwError(() => new Error('boom')) : of({ totalPages: 2 })));

    await expect(lastValueFrom(loadAllPages(loadPage))).rejects.toThrow('boom');
  });
});
