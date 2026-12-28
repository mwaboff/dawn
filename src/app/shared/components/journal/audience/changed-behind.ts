import { Signal, computed, inject, linkedSignal, untracked } from '@angular/core';

import { JournalStore } from '../journal-store.service';
import { readFirst } from './read-first';

/** What a window knows of the page behind it. */
export interface ChangedBehind {
  /** The page, or the thing on it, says something else than when the window came up. */
  readonly hasChanged: Signal<boolean>;
  /** A tap or a key came before the GM can have read that. */
  readonly hasToRead: (event: Pick<Event, 'timeStamp'>) => boolean;
}

/**
 * For a window that gives something to players. It covers the page, which can change on another device meanwhile. Call it where `inject` works.
 *
 * @param id of the page, or of the thing on it, that the window is about
 */
export function changedBehind(id: () => string): ChangedBehind {
  const store = inject(JournalStore);
  const count = () => store.changedElsewhere().get(id()) ?? 0;
  const atStart = linkedSignal<string, number>({ source: id, computation: (now, before) => (before?.source === now ? before.value : untracked(count)) });
  const hasChanged = computed(() => count() !== atStart());
  return { hasChanged, hasToRead: readFirst(() => (hasChanged() ? `${count()}` : null)) };
}
