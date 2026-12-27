import { Signal, linkedSignal, untracked } from '@angular/core';

import { JournalAudience, JournalPageRef, JournalPlayer } from '../../../models/journal-api.model';
import { AudienceOption } from './audience-choice/audience-choice';
import { EVERYONE, GM_ONLY } from './audience-changes';
import { audienceWords } from './audience-words';

/**
 * Whether "Like the page" is a choice of its own. It says the same as "Everyone" while everyone has the page. Decided
 * when the window opens, so that no row comes or goes under a finger.
 *
 * @param isOpen for a window that is there before it opens
 */
export function likePageWhenOpened(page: () => JournalAudience | null, isOpen: () => boolean = () => true): Signal<boolean> {
  return linkedSignal({ source: isOpen, computation: () => untracked(page)?.kind !== 'ALL' });
}

/**
 * The choices for a page, or for something on a page. They depend on nothing that can change while the window is open.
 *
 * @param audience who it is for by itself, if that is known
 * @param readers who sees it, if that is known
 * @param page what it stands on. Null for a page itself
 * @param isLine of an evening. Who has the page follows from its lines, so it is nothing to choose
 * @param hasLikePage from {@link likePageWhenOpened}
 */
export function audienceOptions({ audience, readers, page, isLine = false, players, hasLikePage }: {
  audience?: JournalAudience; readers?: JournalAudience; page: Pick<JournalPageRef, 'kind'> & { audience: JournalAudience } | null; players: readonly JournalPlayer[];
  isLine?: boolean; hasLikePage: boolean;
}): AudienceOption[] {
  const everyone: AudienceOption = { id: 'everyone', label: 'Everyone', note: 'Also players who join later', sign: EVERYONE, isChosen: readers?.kind === 'ALL' };
  if (!page || isLine || !hasLikePage) return [everyone, { id: 'gmOnly', label: 'GM only', sign: GM_ONLY, isChosen: audience?.kind === 'GM' }];
  const isLikePage = audience?.kind === 'ALL';
  return [
    { ...everyone, isChosen: everyone.isChosen && !isLikePage },
    {
      id: 'likePage', label: page.kind === 'MAP' ? 'Like the map' : 'Like the page', note: audienceWords(page.audience, players), sign: page.audience,
      isChosen: isLikePage,
    },
    { id: 'gmOnly', label: 'Always GM only', sign: GM_ONLY, isChosen: audience?.kind === 'GM' },
  ];
}
