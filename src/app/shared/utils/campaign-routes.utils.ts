/** Paths of a campaign's pages, so that links and code build the same strings. */
export function campaignPath(id: number): string {
  return `/campaign/${id}`;
}

export function campaignGmScreenPath(id: number): string {
  return `/campaign/${id}/gm-screen`;
}

export function campaignJournalPath(id: number): string {
  return `/campaign/${id}/journal`;
}

/** The query of the Journal's address that leads to what is on the table. */
export const JOURNAL_TABLE_VIEW = { view: 'table' } as const;
