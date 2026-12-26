/** Plain segments only: no second slash, no backslash, nothing encoded. What follows `?` or `#` can't lead anywhere else. */
const PATH_IN_APP = /^(?:\/[\w-]+)+(?:[?#].*)?$/;

/** Going back to these after signing in would only ask for the same thing again. */
const SIGN_IN_PAGES = /^\/(?:auth|choose-username)(?:[/?#]|$)/;

/**
 * Narrows a return address to a path inside this app, or to null. It comes out of the address bar, so
 * it can be anything: `//evil.test`, `/\evil.test` or an absolute address would lead to another site
 * from a link that looks like ours.
 */
export function safeReturnPath(raw: string | null): string | null {
  return raw !== null && PATH_IN_APP.test(raw) && !SIGN_IN_PAGES.test(raw) ? raw : null;
}
