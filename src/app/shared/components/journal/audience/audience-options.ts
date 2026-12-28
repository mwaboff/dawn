import { Signal, linkedSignal, untracked } from '@angular/core';

import { JournalAudience, JournalPlayer } from '../../../models/journal-api.model';
import { AudienceOption } from './audience-choice/audience-choice';
import { EVERYONE, GM_ONLY } from './audience-changes';
import { audienceWords } from './audience-words';
import { PageAround, sameAsPage } from './part-readers';

/**
 * Whether "Same as the page" is a choice of its own. It says the same as "Everyone" while everyone has the page. Decided
 * when the window opens, so that no row comes or goes under a finger.
 *
 * @param isOpen for a window that is there before it opens
 */
export function samePageWhenOpened(page: () => JournalAudience | null, isOpen: () => boolean = () => true): Signal<boolean> {
  return linkedSignal({ source: isOpen, computation: () => untracked(page)?.kind !== 'ALL' });
}

/**
 * The choices for a page, or for something on a page. They depend on nothing that can change while the window is open.
 *
 * @param audience who it is for by itself, if that is known
 * @param readers who sees it, if that is known
 * @param page what it stands on. Null for a page itself
 * @param isLine of an evening. Who has the page follows from its lines, so it is nothing to choose
 * @param hasSamePage from {@link samePageWhenOpened}
 */
export function audienceOptions({ audience, readers, page, isLine = false, players, hasSamePage }: {
  audience?: JournalAudience; readers?: JournalAudience; page: PageAround | null; players: readonly JournalPlayer[];
  isLine?: boolean; hasSamePage: boolean;
}): AudienceOption[] {
  const everyone: AudienceOption = { id: 'everyone', label: 'Everyone', note: 'Also players who join later', sign: EVERYONE, isChosen: readers?.kind === 'ALL' };
  if (!page || isLine || !hasSamePage) return [everyone, { id: 'gmOnly', label: 'GM only', sign: GM_ONLY, isChosen: audience?.kind === 'GM' }];
  const isSame = audience?.kind === 'ALL';
  return [
    { ...everyone, isChosen: everyone.isChosen && !isSame },
    {
      id: 'samePage', label: sameAsPage(page.kind), sign: page.audience, isChosen: isSame,
      note: page.audience.kind === 'GM' ? 'GM only until you share it' : audienceWords(page.audience, players),
    },
    { id: 'gmOnly', label: 'Always GM only', sign: GM_ONLY, isChosen: audience?.kind === 'GM' },
  ];
}
