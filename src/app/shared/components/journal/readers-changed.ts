import { HttpErrorResponse } from '@angular/common/http';

/** The `readers` of a page that only GMs read, whatever stands on it. Known without asking, for a new page. */
export const READERS_OF_HIDDEN_PAGE = 'GM';

/** The page has other readers than the screen showed. The server has saved nothing. */
export function isReadersChanged(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 409 && (error.error as { error?: string } | null)?.error === 'Readers Changed';
}
