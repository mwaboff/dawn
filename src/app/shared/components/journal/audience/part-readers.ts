import { JournalAudience } from '../../../models/journal-api.model';

/** Who sees a part of a page now: `ALL` on a part is everyone who has the page. */
export function partReaders(page: JournalAudience, part: JournalAudience): JournalAudience {
  if (page.kind === 'SOME' && part.kind === 'SOME') {
    const userIds = part.userIds.filter(id => page.userIds.includes(id));
    return userIds.length > 0 ? { kind: 'SOME', userIds } : { kind: 'GM' };
  }
  return part.kind === 'ALL' || page.kind === 'GM' ? page : part;
}
