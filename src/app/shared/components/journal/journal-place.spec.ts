import { signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalPageSummary } from '../../models/journal-api.model';
import { journalEntry, journalIndex } from '../../testing/journal-samples';
import { AnyJournalIndex } from './journal-contents';
import { JOURNAL_START, JournalPlace, JournalSpot, JournalWay, compareWays, wayBefore } from './journal-place';

const page = (pageId: string, partId?: string): JournalSpot => ({ kind: 'page', pageId, partId });
const people: JournalSpot = { kind: 'section', section: 'people' };

describe('JournalPlace', () => {
  const index = signal<AnyJournalIndex | null>(null);
  const outside = signal<string | null>(null);
  const way = signal<JournalWay>(JOURNAL_START);
  const isSearching = signal(false);
  let scrolled = 0;
  /** What stands beside the list by itself. */
  let beside: JournalSpot | null = null;
  const leave = vi.fn();
  let place: JournalPlace;

  const hasPages = (...pages: JournalPageSummary[]) => index.set(journalIndex(pages));

  beforeEach(() => {
    hasPages(journalEntry('silas', { title: 'Silas' }), journalEntry('inn', { title: 'The inn', kind: 'PLACE' }));
    outside.set(null);
    way.set(JOURNAL_START);
    isSearching.set(false);
    scrolled = 0;
    beside = null;
    leave.mockClear();
    place = new JournalPlace(way, { index, outside, isSearching, leave, beside: () => beside, scrolled: () => scrolled });
  });

  it.each<[JournalSpot, string]>([
    [{ kind: 'start' }, 'Journal'],
    [people, 'People'],
    [page('silas'), 'Silas'],
    [{ kind: 'table' }, 'On the table'],
    [{ kind: 'notes' }, 'Session notes'],
  ])('names the place it goes back to: %o', (from, name) => {
    way.set({ at: from, trail: [] });
    place.go(page('inn'));

    expect(place.backLabel()).toBe(name);
  });

  it('leads back to the sheet from the table, if somebody came straight from there', () => {
    outside.set('Sheet');
    way.set({ at: { kind: 'table' }, trail: [] });

    expect(place.backLabel()).toBe('Sheet');
    place.back();
    expect(leave).toHaveBeenCalledOnce();
  });

  it('leads back to the list from what was pressed beside it, once that has made way, but not from an address', () => {
    beside = page('silas');
    place.go(page('silas'));
    expect(way()).toEqual({ at: page('silas'), trail: [] });
    place.comeFromList();
    place.comeFromList();
    expect(way()).toEqual({ at: page('silas'), trail: [{ kind: 'start' }] });

    outside.set('Campaign');
    way.set({ at: page('silas'), trail: [] });
    place.comeFromList();
    expect(way().trail).toEqual([]);
  });

  it('calls the list it leaves the search while there are words in the field, and goes back to it', () => {
    isSearching.set(true);
    scrolled = 320;
    place.go(page('inn'));

    expect(place.backLabel()).toBe('Search');
    place.back();
    expect(way()).toEqual({ at: { kind: 'search', scroll: 320 }, trail: [] });
    expect(place.backLabel()).toBeNull();
  });

  it('calls it the start again once the field is empty', () => {
    way.set({ at: { kind: 'search' }, trail: [] });
    place.go(page('inn'));

    expect(way().trail).toEqual([{ kind: 'start', scroll: 0 }]);
    expect(place.backLabel()).toBe('Journal');
  });

  it('does not lead back to a search whose words are gone, as after a reload', () => {
    way.set({ at: page('inn'), trail: [{ kind: 'search' }] });

    expect(place.backLabel()).toBe('Journal');
    place.back();
    expect(way()).toEqual(JOURNAL_START);
  });

  it('goes back to where the user was on a page, not to the part they were led to', () => {
    way.set({ at: page('silas', 'debt'), trail: [] });
    scrolled = 90;
    place.go(page('inn'));
    place.back();

    expect(way().at).toEqual({ kind: 'page', pageId: 'silas', scroll: 90 });
  });

  it('goes back step by step', () => {
    place.go(people);
    place.go(page('silas'));
    place.go(page('inn'));

    const labels = [0, 1, 2].map(() => {
      const label = place.backLabel();
      place.back();
      return label;
    });

    expect(labels).toEqual(['Silas', 'People', 'Journal']);
    expect(place.at().kind).toBe('start');
  });

  it('skips a page that is gone, and never leads to where the user is already', () => {
    place.go(page('inn'));
    place.go(page('silas'));
    place.go(page('inn'));
    hasPages(journalEntry('inn', { title: 'The inn', kind: 'PLACE' }));

    expect(place.backLabel()).toBe('Journal');
  });

  it('skips a section in which nothing is left', () => {
    place.go(people);
    place.go(page('inn'));
    hasPages(journalEntry('inn', { kind: 'PLACE' }));

    expect(place.backLabel()).toBe('Journal');
  });

  it('leads from a page opened by its address to the start', () => {
    way.set({ at: page('silas'), trail: [] });

    expect(place.backLabel()).toBe('Journal');
    place.back();
    expect(way()).toEqual(JOURNAL_START);
  });

  it('leaves the Journal from the start, if something is before it', () => {
    expect(place.backLabel()).toBeNull();
    place.back();
    expect(leave).not.toHaveBeenCalled();

    outside.set('Sheet');
    expect(place.backLabel()).toBe('Sheet');
    place.back();
    expect(leave).toHaveBeenCalledOnce();
  });

  it('adds nothing to the trail for another part of the same page', () => {
    place.go(page('silas'));
    place.go(page('silas', 'debt'));

    expect(way().at).toEqual(page('silas', 'debt'));
    expect(way().trail).toHaveLength(1);
  });

  it('makes no step of what stood beside the list already', () => {
    beside = page('silas');
    place.go(page('silas'));

    expect(way()).toEqual({ at: page('silas'), trail: [] });
  });

  it('drops the notice for good once the user has left the start, also if the host moved them', () => {
    place.go(people);
    place.startOver('takenBack');
    expect(place.notice()).toBe('takenBack');

    way.set({ at: people, trail: [] });
    expect(place.notice()).toBeNull();
    way.set(JOURNAL_START);
    expect(place.notice()).toBeNull();
  });

  it('keeps no titles', () => {
    place.go(page('silas'));
    place.go(page('inn'));

    expect(JSON.stringify(way())).not.toMatch(/Silas|The inn/);
  });

  it('leads back from a new page to its section, wherever it was begun', () => {
    way.set({ at: { kind: 'notes' }, trail: [] });
    place.goToNew('silas', 'people');

    expect(place.at()).toEqual(page('silas'));
    expect(place.backLabel()).toBe('People');
    place.back();
    expect(place.backLabel()).toBe('Journal');
  });

  it('remembers how far down the user was, not the part they were led to', () => {
    way.set({ at: page('silas', 'x1'), trail: [people] });
    scrolled = 340;
    place.markScroll();

    expect(way()).toEqual({ at: { kind: 'page', pageId: 'silas', scroll: 340 }, trail: [people] });
  });
});

describe('compareWays', () => {
  const start: JournalSpot = { kind: 'start' };
  const deep: JournalWay = { at: page('inn'), trail: [start, people, page('silas')] };

  it('knows a step further', () => {
    const before: JournalWay = { at: page('silas'), trail: [start, people] };

    expect(compareWays(before, deep)).toEqual({ kind: 'further', steps: 1 });
    expect(compareWays(JOURNAL_START, deep)).toEqual({ kind: 'further', steps: 3 });
  });

  it('takes another part of the same page for the same place', () => {
    expect(compareWays(deep, { ...deep, at: page('inn', 'cellar') })).toEqual({ kind: 'further', steps: 0 });
  });

  it('takes the list with a search for the same place as without', () => {
    const found: JournalWay = { at: page('inn'), trail: [{ kind: 'search' }] };

    expect(compareWays(JOURNAL_START, found)).toEqual({ kind: 'further', steps: 1 });
    expect(compareWays(found, { at: { kind: 'search' }, trail: [] })).toEqual({ kind: 'back', steps: 1 });
  });

  it('counts the steps back', () => {
    expect(compareWays(deep, { at: page('silas'), trail: [start, people] })).toEqual({ kind: 'back', steps: 1 });
    expect(compareWays(deep, { at: { ...people, scroll: 40 }, trail: [start] })).toEqual({ kind: 'back', steps: 2 });
  });

  it('counts being sent to the start one came from as steps back', () => {
    expect(compareWays(deep, JOURNAL_START)).toEqual({ kind: 'back', steps: 3 });
  });

  it.each<[string, JournalWay, JournalWay, number]>([
    ['the start after a page opened by its address', { at: page('silas'), trail: [] }, JOURNAL_START, 0],
    ['another page', { at: page('silas'), trail: [start] }, { at: page('inn'), trail: [start] }, 0],
    ['a new page and its section', { at: page('silas'), trail: [start] }, { at: page('new'), trail: [start, people] }, 1],
  ])('knows another place instead of the last: %s', (_, before, now, steps) => {
    expect(compareWays(before, now)).toEqual({ kind: 'instead', steps });
  });

  it('calls everything else elsewhere', () => {
    expect(compareWays(deep, { at: page('other'), trail: [start, people] })).toEqual({ kind: 'elsewhere' });
  });
});

describe('wayBefore', () => {
  it('leaves out the last places', () => {
    const way: JournalWay = { at: page('inn'), trail: [people, page('silas')] };

    expect(wayBefore(way, 0)).toEqual(way);
    expect(wayBefore(way, 2)).toEqual({ at: people, trail: [] });
  });
});
