/** The page that a link to the Journal stands on, by the name that the way back has. */
export type JournalOrigin = 'Sheet' | 'Campaign';

/** For the `state` of the link. The Journal then leads back to that page. */
export function comingFrom(journalOrigin: JournalOrigin): { readonly journalOrigin: JournalOrigin } {
  return { journalOrigin };
}
