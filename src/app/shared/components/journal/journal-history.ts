import { Location } from '@angular/common';
import { DestroyRef, WritableSignal, effect, inject, signal, untracked } from '@angular/core';

import { entriesOnTop } from '../../utils/close-on-back.utils';
import { JournalOrigin } from './journal-link/journal-origin';
import { JournalSpot, JournalStep, JournalWay, compareWays, isSamePlace, wayBefore } from './journal-place';

/** What a page with the Journal keeps in an entry of the browser's history. Only ids, no titles. */
export interface JournalEntry {
  readonly way: JournalWay;
  /** The open tab, where the Journal is one of several. */
  readonly tab?: string;
  /** The page before the first entry, if a link there led here. */
  readonly origin?: JournalOrigin;
  /** Entries of this page before this one. */
  readonly entriesBehind: number;
  /** How many of them, counted from here, are the last places of the trail. */
  readonly placesBehind: number;
}

/** For a page whose address names the place. */
export interface AddressOfPlace {
  /** The place that an address leads to. */
  readonly spotAt: (url: string) => JournalSpot;
  /** Goes to the address of the entry, which becomes a new one or takes the place of the one that the browser is at. */
  readonly write: (entry: JournalEntry, isNew: boolean) => void;
}

/** What {@link JournalHistory} needs to know of its page. */
export interface PageOfHistory {
  /** Without it the address stays the same everywhere in the Journal. */
  readonly address?: AddressOfPlace;
  /** For a page on which the Journal is one of several tabs. Another tab adds no entry. */
  readonly tabs?: {
    readonly open: () => string;
    /** The browser has gone to an entry with this tab. */
    readonly show: (tab: string) => void;
  };
  /** Closes what lies over the place, and says whether there was something. The browser's Back does that first. */
  readonly closeFront?: () => boolean;
}

/**
 * Keeps the browser's history in step with the way through the Journal, in both directions, so that the
 * browser's Back does the same as the Journal's own. Make it in a field of the page.
 */
export class JournalHistory {
  private readonly location = inject(Location);
  /** The address of this page without the place. */
  private readonly path = pathOf(this.location.path());
  /** The entry that the browser is at. */
  private entry: JournalEntry;
  /** The next move of the browser is this one's own. */
  private isGoingBack = false;
  /** Something was closed instead of going back, and the browser is on its way to the entry again. */
  private isReturning = false;
  readonly way: WritableSignal<JournalWay>;
  /** The tab that was open here before a reload, or before the user left and came back. */
  readonly tabBefore: string | undefined;
  /** Where a link led here from, or undefined. */
  readonly origin: JournalOrigin | undefined;

  constructor(private readonly page: PageOfHistory) {
    this.entry = this.readEntry(this.location.getState());
    this.way = signal(this.entry.way);
    this.tabBefore = this.entry.tab;
    this.origin = this.entry.origin;
    const moves = this.location.subscribe(({ state, url }) => {
      if (url && pathOf(url) === this.path) this.onBrowserMoved(this.readEntry(state, url));
    });
    inject(DestroyRef).onDestroy(() => moves.unsubscribe());
    effect(() => {
      const [way, tab] = [this.way(), page.tabs?.open()];
      untracked(() => {
        // It would write over the entry that the browser is at until then.
        if (!this.isReturning) this.follow(way, tab);
      });
    });
  }

  /** For a page that hears first that the browser's Back is about to leave it. If this closes something, the page has to stay. */
  closeFront(): boolean {
    this.isReturning = this.page.closeFront?.() === true;
    return this.isReturning;
  }

  /** Goes back to the page that led here, over all entries of the Journal. */
  leave(): void {
    this.location.historyGo(-this.entry.entriesBehind - 1);
  }

  private follow(way: JournalWay, tab: string | undefined): void {
    const { entry } = this;
    const move = compareWays(entry.way, way);

    if (move.kind === 'back' && move.steps <= entry.placesBehind) {
      // The user went back in the Journal, to a place that has an entry.
      this.entry = { ...entry, way };
      this.isGoingBack = true;
      // A picture on the whole screen goes with the page that was taken back.
      this.location.historyGo(-move.steps - entriesOnTop(this.location));
    } else if (move.kind === 'back' || move.kind === 'elsewhere') {
      // They were sent to a place that has none. The entries behind are no longer those of the trail.
      this.write({ ...entry, way, tab, placesBehind: 0 }, false);
    } else if (move.kind === 'further' && move.steps === 0) {
      // The same place, perhaps another part of its page, or another tab.
      this.entry = { ...entry, way };
      if (tab !== entry.tab) this.write({ ...entry, way, tab }, false);
    } else {
      // They went on, sometimes by more than one place. The first can stand where the last one was.
      if (move.kind === 'instead') this.write({ ...entry, way: wayBefore(way, move.steps), tab }, false);
      for (let more = move.steps - 1; more >= 0; more--) {
        const { entriesBehind, placesBehind } = this.entry;
        this.write({ way: wayBefore(way, more), tab, origin: entry.origin, entriesBehind: entriesBehind + 1, placesBehind: placesBehind + 1 }, true);
      }
    }
  }

  /** Back and Forward, the browser's or our own. */
  private onBrowserMoved(entry: JournalEntry): void {
    const [isOwn, wasReturning] = [this.isGoingBack, this.isReturning];
    this.isGoingBack = false;
    this.isReturning = false;
    const stepsBack = this.entry.entriesBehind - entry.entriesBehind;
    if (wasReturning && stepsBack === 0) {
      // What was closed may have led to another place.
      this.follow(this.way(), this.page.tabs?.open());
      return;
    }
    if (!isOwn && stepsBack !== 0 && this.closeFront()) {
      this.location.historyGo(stepsBack);
      return;
    }
    const { at, trail } = this.way();
    // An entry was written on arrival. How far down the user was when they left, only the trail knows.
    const left: JournalStep | undefined = [...trail, at][entry.way.trail.length];
    const isBack = left && isSamePlace(left, entry.way.at);
    this.entry = isBack ? { ...entry, way: { ...entry.way, at: left } } : entry;
    this.way.set(this.entry.way);
    if (!isOwn && entry.tab) this.page.tabs?.show(entry.tab);
  }

  private write(entry: JournalEntry, isNew: boolean): void {
    const left = this.entry;
    this.entry = entry;
    if (this.page.address) {
      this.page.address.write(entry, isNew);
      return;
    }
    // What is left may have come without an entry of ours.
    this.location.replaceState(this.location.path(true), '', this.withState(isNew ? left : entry));
    if (isNew) this.location.go(this.location.path(true), '', this.withState(entry));
  }

  /** With what the router keeps there. */
  private withState(journal: JournalEntry): object {
    return { ...(this.location.getState() as object | null), journal };
  }

  private readEntry(state: unknown, url = this.location.path()): JournalEntry {
    const { journal, journalOrigin } = (state ?? {}) as { journal?: JournalEntry; journalOrigin?: JournalOrigin };
    return journal ?? {
      way: { at: this.page.address?.spotAt(url) ?? { kind: 'start' }, trail: [] },
      origin: journalOrigin,
      entriesBehind: 0,
      placesBehind: 0,
    };
  }
}

function pathOf(url: string): string {
  return url.split('?')[0];
}
