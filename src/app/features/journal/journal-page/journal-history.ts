import { Location } from '@angular/common';
import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { JournalStep, JournalWay, compareWays, isSamePlace } from '../../../shared/components/journal/journal-place';
import { JournalOrigin } from '../../../shared/components/journal/journal-link/journal-origin';
import { entriesOnTop } from '../../../shared/utils/close-on-back.utils';
import { addressOf, spotAt } from './journal-address';

/** What this page keeps in an entry of the browser's history. Only ids, no titles. */
interface JournalEntry {
  readonly way: JournalWay;
  /** The page before the first entry, if a link there led here. */
  readonly origin?: JournalOrigin;
  /** Entries of this page before this one. */
  readonly entriesBehind: number;
  /** How many of them, counted from here, are the last places of the trail. */
  readonly placesBehind: number;
}

/**
 * Keeps the browser's history in step with the way through the Journal, in both directions, so that the
 * browser's Back does the same as the Journal's own.
 */
@Injectable()
export class JournalHistory {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);

  /** The address of this page without the place. */
  private readonly path = pathOf(this.location.path());
  /** The entry that the browser is at. */
  private entry = this.readEntry(this.location.getState());
  readonly way = signal(this.entry.way);
  /** Where a link led here from, or undefined. */
  readonly origin = this.entry.origin;

  constructor() {
    const leaving = this.location.subscribe(({ state, url }) => {
      if (url && pathOf(url) === this.path) this.onBrowserMoved(this.readEntry(state, url));
    });
    inject(DestroyRef).onDestroy(() => leaving.unsubscribe());
    effect(() => {
      const way = this.way();
      untracked(() => this.follow(way));
    });
  }

  /** Goes back to the page that led here, over all entries of the Journal. */
  leave(): void {
    this.location.historyGo(-this.entry.entriesBehind - 1);
  }

  private follow(way: JournalWay): void {
    const { entry } = this;
    if (way === entry.way) return;
    const move = compareWays(entry.way, way);
    this.entry = { ...entry, way };

    if (move.kind === 'back' && move.steps <= entry.placesBehind) {
      // A picture on the whole screen goes with the page that was taken back.
      this.location.historyGo(-move.steps - entriesOnTop(this.location));
    } else if (move.kind === 'further') {
      this.write({ ...this.entry, entriesBehind: entry.entriesBehind + 1, placesBehind: entry.placesBehind + 1 }, false);
    } else if (!isSamePlace(way.at, entry.way.at)) {
      this.write({ ...this.entry, placesBehind: 0 }, true);
    }
  }

  /** Back and Forward, the browser's or our own. */
  private onBrowserMoved(entry: JournalEntry): void {
    const { at, trail } = this.way();
    // An entry was written on arrival. How far down the user was when they left, only the trail knows.
    const left: JournalStep | undefined = [...trail, at][entry.way.trail.length];
    const isBack = left && isSamePlace(left, entry.way.at);
    this.entry = isBack ? { ...entry, way: { ...entry.way, at: left } } : entry;
    this.way.set(this.entry.way);
  }

  private write(entry: JournalEntry, replaceUrl: boolean): void {
    this.entry = entry;
    void this.router.navigate([], {
      relativeTo: this.route, queryParams: addressOf(entry.way.at), state: { journal: entry }, replaceUrl,
    });
  }

  private readEntry(state: unknown, url = this.location.path()): JournalEntry {
    const { journal, journalOrigin } = (state ?? {}) as { journal?: JournalEntry; journalOrigin?: JournalOrigin };
    return journal ?? {
      way: { at: spotAt(this.router.parseUrl(url).queryParams), trail: [] },
      origin: journalOrigin,
      entriesBehind: 0,
      placesBehind: 0,
    };
  }
}

function pathOf(url: string): string {
  return url.split('?')[0];
}
