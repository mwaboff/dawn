import { errorNameOf, statusOf } from '../../utils/http-error.utils';

/** The `readers` of a page, or of a line, that only GMs read. Known without asking, for a new one. */
export const READERS_OF_HIDDEN_PAGE = 'GM';

/** Long enough to notice, in ms, that others can see the page than the GM thought. So long nothing on the screen gives it to anybody. */
export const READING_MS = 1000;

/** What was to be given to players isn't as the screen showed it. The server has given nothing. */
export function isNotAsSeen(error: unknown): boolean {
  return statusOf(error) === 409 && errorNameOf(error) === 'Edit Conflict';
}

/** The page has other readers than the screen showed. The server has saved nothing. */
export function isReadersChanged(error: unknown): boolean {
  return statusOf(error) === 409 && errorNameOf(error) === 'Readers Changed';
}
