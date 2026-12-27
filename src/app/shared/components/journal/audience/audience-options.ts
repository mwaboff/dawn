import { JournalAudience, JournalPageRef, JournalPlayer } from '../../../models/journal-api.model';
import { AudienceOption } from './audience-choice/audience-choice';
import { EVERYONE, GM_ONLY } from './audience-changes';
import { audienceWords } from './audience-words';

/**
 * The choices for a page, or for something on a page. Always the same ones, whoever sees it now.
 *
 * @param audience who it is for by itself, if that is known
 * @param readers who sees it, if that is known
 * @param page what it stands on. Null for a page itself
 */
export function audienceOptions({ audience, readers, page, players }: {
  audience?: JournalAudience; readers?: JournalAudience; page: Pick<JournalPageRef, 'kind'> & { audience: JournalAudience } | null; players: readonly JournalPlayer[];
}): AudienceOption[] {
  const everyone: AudienceOption = { id: 'everyone', label: 'Everyone', note: 'Also players who join later', sign: EVERYONE, isChosen: readers?.kind === 'ALL' };
  if (!page) return [everyone, { id: 'gmOnly', label: 'GM only', sign: GM_ONLY, isChosen: audience?.kind === 'GM' }];
  return [
    everyone,
    {
      id: 'likePage', label: page.kind === 'MAP' ? 'Like the map' : 'Like the page', note: audienceWords(page.audience, players), sign: page.audience,
      isChosen: audience?.kind === 'ALL',
    },
    { id: 'gmOnly', label: 'Always GM only', sign: GM_ONLY, isChosen: audience?.kind === 'GM' },
  ];
}
