import { Observable, forkJoin, map, of, switchMap } from 'rxjs';

/** The most the server gives in one answer. */
export const MAX_PAGE_SIZE = 100;

/** Every page of a list, in order: the first one alone, because it says how many there are, then the rest at once. */
export function loadAllPages<Page extends { totalPages: number }>(
  loadPage: (page: number) => Observable<Page>,
): Observable<Page[]> {
  return loadPage(0).pipe(
    switchMap(first => {
      const otherPages = Array.from({ length: Math.max(first.totalPages - 1, 0) }, (_, index) => loadPage(index + 1));
      return otherPages.length ? forkJoin(otherPages).pipe(map(rest => [first, ...rest])) : of([first]);
    }),
  );
}
