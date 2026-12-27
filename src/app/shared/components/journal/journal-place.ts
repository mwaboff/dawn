import { Signal, WritableSignal, computed, linkedSignal } from '@angular/core';

import { AnyJournalIndex, JournalSectionId, entriesOf, findPage, sectionById } from './journal-contents';

/** Somewhere in the Journal. Only ids: the title of a page that was taken back must not live on in here. */
export type JournalSpot =
  | { readonly kind: 'start' }
  | { readonly kind: 'section'; readonly section: JournalSectionId }
  /** With `partId` it opens at that part. */
  | { readonly kind: 'page'; readonly pageId: string; readonly partId?: string }
  /** A character without a page, for a GM who may write one. */
  | { readonly kind: 'character'; readonly sheetId: number }
  /** The list with words in its field. They are no part of the place: they stay in memory, out of the browser's history. */
  | { readonly kind: 'search' }
  | { readonly kind: 'table' }
  | { readonly kind: 'notes' };

/** `scroll`: how far down the user was when they left it, in px. */
export type JournalStep = JournalSpot & { readonly scroll?: number };

/** Where the user is, and where they came from, the last place at the end. */
export interface JournalWay {
  readonly at: JournalStep;
  readonly trail: readonly JournalStep[];
}

export const JOURNAL_START: JournalWay = { at: { kind: 'start' }, trail: [] };

/** Why the user is back at the start without having asked. */
export type JournalNotice = 'takenBack' | 'notInJournal' | 'deleted';

/** What {@link JournalPlace} needs to know of the view. */
export interface ViewForPlace {
  readonly index: Signal<AnyJournalIndex | null>;
  /** The name of what lies before the Journal, or null if there is nothing to go back to. */
  readonly outside: Signal<string | null>;
  /** There are words in the search field. */
  readonly isSearching: Signal<boolean>;
  readonly leave: () => void;
  /** What stands beside the list, also without the user having gone there. Null where there is no room for both. */
  readonly beside: () => JournalSpot | null;
  readonly scrolled: () => number;
}

/** Moves through the Journal, and finds the way back: to the last place that is still there. */
export class JournalPlace {
  readonly at = computed(() => this.way().at);
  /** Stands until the user leaves the start, however they do it. */
  readonly notice = linkedSignal<boolean, JournalNotice | null>({
    source: () => this.at().kind === 'start',
    computation: () => null,
  });

  /** Where Back leads: a place on the trail, by its number, or beyond the start, or nowhere. */
  private readonly backTo = computed<number | 'start' | 'outside' | null>(() => {
    const { at, trail } = this.way();
    const last = trail.map(step => this.nameOf(step) !== null && !isSamePlace(step, at)).lastIndexOf(true);
    if (last >= 0) return last;
    // A character sheet leads straight to the table.
    if (!isList(at) && !(at.kind === 'table' && this.view.outside() !== null)) return 'start';
    return this.view.outside() === null ? null : 'outside';
  });
  readonly backLabel = computed(() => {
    const to = this.backTo();
    if (to === null) return null;
    if (to === 'outside') return this.view.outside();
    return to === 'start' ? 'Journal' : this.nameOf(this.way().trail[to]);
  });

  constructor(private readonly way: WritableSignal<JournalWay>, private readonly view: ViewForPlace) {}

  go(spot: JournalSpot): void {
    const { at, trail } = this.way();
    // What is left of the list is the search if there is one, so that Back leads to the hits and says so.
    const left: JournalStep = isList(at) ? { kind: this.view.isSearching() ? 'search' : 'start' } : at;
    const beside = this.view.beside();
    const isThere = isSamePlace(spot, left) || (beside !== null && isSamePlace(spot, beside));
    this.way.set({ at: spot, trail: isThere ? trail : [...trail, leftAt(left, this.view.scrolled())] });
  }

  /**
   * The list has made way for this place. It was pressed while it stood beside the list, so there is no step yet to go back.
   * On a page of its own the Journal can begin at any place.
   */
  comeFromList(): void {
    const { at, trail } = this.way();
    if (trail.length === 0 && this.view.outside() === null) this.way.set({ at, trail: [{ kind: 'start' }] });
  }

  back(): void {
    const to = this.backTo();
    if (to === null) return;
    if (to === 'outside') {
      this.view.leave();
      return;
    }
    const { trail } = this.way();
    this.way.set(to === 'start' ? JOURNAL_START : { at: trail[to], trail: trail.slice(0, to) });
  }

  /** To a page that was made just now. Back leads to its section, wherever it was begun. */
  goToNew(pageId: string, section: JournalSectionId): void {
    this.way.set({ at: { kind: 'page', pageId }, trail: [{ kind: 'start' }, { kind: 'section', section }] });
  }

  /** For something that takes the place's room for a while: afterwards the user finds their own line again. */
  markScroll(scroll = this.view.scrolled()): void {
    this.way.update(({ at, trail }) => ({ at: leftAt(at, scroll), trail }));
  }

  /** For when the place the user is at is no longer there. */
  startOver(notice: JournalNotice | null = null): void {
    this.way.set({ ...JOURNAL_START });
    this.notice.set(notice);
  }

  /** Null for a place that is gone. */
  private nameOf(spot: JournalSpot): string | null {
    const index = this.view.index();
    switch (spot.kind) {
      case 'start': return 'Journal';
      case 'search': return this.view.isSearching() ? 'Search' : null;
      case 'table': return 'On the table';
      case 'notes': return 'Session notes';
      case 'page': return (index && findPage(index, spot.pageId)?.title) ?? null;
      case 'character': return index?.characters.find(({ sheetId }) => sheetId === spot.sheetId)?.name ?? null;
      case 'section': {
        const section = sectionById(spot.section);
        return index && entriesOf(index, section).length > 0 ? section.title : null;
      }
    }
  }
}

/** The list, with or without a search in it: one screen. */
export function isList(spot: JournalSpot): boolean {
  return spot.kind === 'start' || spot.kind === 'search';
}

/** On the way back the user finds their own place on a page, not the part they were once led to. */
function leftAt(step: JournalStep, scroll: number): JournalStep {
  return step.kind === 'page' ? { kind: 'page', pageId: step.pageId, scroll } : { ...step, scroll };
}

/** Two parts of one page are the same place, and so is the list with and without a search. */
export function isSamePlace(a: JournalSpot, b: JournalSpot): boolean {
  if (isList(a)) return isList(b);
  if (a.kind === 'page' && b.kind === 'page') return a.pageId === b.pageId;
  if (a.kind === 'section' && b.kind === 'section') return a.section === b.section;
  if (a.kind === 'character' && b.kind === 'character') return a.sheetId === b.sheetId;
  return a.kind === b.kind;
}

/**
 * What happened between two ways, for a page that keeps the browser's history in step.
 * - `back`: so many steps back, skipped places included. Also when the user is sent to the start they came from, as after "taken back".
 * - `further`: so many places more, or none if it is still the same place, such as another part of the page.
 * - `instead`: another place where the last one was, and so many more after it.
 * - `elsewhere`: any other jump.
 */
export type JournalMove = { readonly kind: 'back' | 'further' | 'instead'; readonly steps: number } | { readonly kind: 'elsewhere' };

export function compareWays(before: JournalWay, now: JournalWay): JournalMove {
  const [was, is] = [stepsOf(before), stepsOf(now)];
  const parting = was.findIndex((step, i) => i >= is.length || !isSamePlace(step, is[i]));
  if (parting === -1) return { kind: 'further', steps: is.length - was.length };
  if (parting === is.length) return { kind: 'back', steps: was.length - is.length };
  if (parting === was.length - 1) return { kind: 'instead', steps: is.length - was.length };
  return { kind: 'elsewhere' };
}

/** The way as it was so many places ago. */
export function wayBefore(way: JournalWay, places: number): JournalWay {
  const steps = stepsOf(way);
  const last = steps.length - 1 - places;
  return { at: steps[last], trail: steps.slice(0, last) };
}

function stepsOf({ at, trail }: JournalWay): readonly JournalStep[] {
  return [...trail, at];
}
