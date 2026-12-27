import { Params } from '@angular/router';

import { JOURNAL_SECTIONS } from '../../../shared/components/journal/journal-contents';
import { JournalSpot } from '../../../shared/components/journal/journal-place';

/** What the address says of a place. Never words that somebody searched for. */
export function addressOf(spot: JournalSpot): Params {
  switch (spot.kind) {
    case 'page': return { page: spot.pageId };
    case 'section': return { section: spot.section };
    case 'search':
    case 'table': return { view: spot.kind };
    default: return {};
  }
}

/** The place an address leads to. It is the start if it names nothing that exists. */
export function spotAt({ page, section, view }: Params): JournalSpot {
  if (typeof page === 'string' && page) return { kind: 'page', pageId: page };
  const known = JOURNAL_SECTIONS.find(({ id }) => id === section);
  if (known) return { kind: 'section', section: known.id };
  if (view === 'search') return { kind: 'search', words: '' };
  return { kind: view === 'table' ? 'table' : 'start' };
}
