import { HttpErrorResponse } from '@angular/common/http';

/** The `readers` of a page that only GMs read, whatever stands on it. Known without asking, for a new page. */
export const READERS_OF_HIDDEN_PAGE = 'GM';

/** Long enough to notice, in ms, that others can see the page than the GM thought. So long nothing on the screen gives it to anybody. */
export const READING_MS = 1000;

/** The page has other readers than the screen showed. The server has saved nothing. */
export function isReadersChanged(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 409 && (error.error as { error?: string } | null)?.error === 'Readers Changed';
}
