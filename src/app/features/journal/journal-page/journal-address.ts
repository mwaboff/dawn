import { Params } from '@angular/router';

import { JOURNAL_SECTIONS } from '../../../shared/components/journal/journal-contents';
import { JournalSpot } from '../../../shared/components/journal/journal-place';
import { JOURNAL_TABLE_VIEW } from '../../../shared/utils/campaign-routes.utils';

/** What the address says of a place. Those that only the GM screen has need none. */
export function addressOf(spot: JournalSpot): Params {
  switch (spot.kind) {
    case 'page': return { page: spot.pageId };
    case 'section': return { section: spot.section };
    case 'search': return { view: spot.kind };
    case 'table': return JOURNAL_TABLE_VIEW;
    case 'start':
    case 'character':
    case 'notes': return {};
  }
}

/** The place an address leads to. It is the start if it names nothing that exists. */
export function spotAt({ page, section, view }: Params): JournalSpot {
  if (typeof page === 'string' && page) return { kind: 'page', pageId: page };
  const known = JOURNAL_SECTIONS.find(({ id }) => id === section);
  if (known) return { kind: 'section', section: known.id };
  return { kind: view === 'table' || view === 'search' ? view : 'start' };
}
