import { Location } from '@angular/common';
import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalEntry, JournalHistory } from './journal-history';
import { JOURNAL_START, JournalSpot, JournalWay } from './journal-place';

const start: JournalSpot = { kind: 'start' };
const people: JournalSpot = { kind: 'section', section: 'people' };
const page = (pageId: string): JournalSpot => ({ kind: 'page', pageId });
const wayTo = (...spots: JournalSpot[]): JournalWay => ({ at: spots.at(-1)!, trail: spots.slice(0, -1) });

/** On a page whose address stays the same everywhere in the Journal. With an address: `journal-page.spec.ts`. */
describe('JournalHistory', () => {
  let location: Location;
  let host: EnvironmentInjector;
  let history: JournalHistory;
  const tab = signal('journal');
  const show = vi.fn((shown: string) => tab.set(shown));
  const closeFront = vi.fn(() => false);

  const entry = () => (location.getState() as { journal?: JournalEntry }).journal;
  const isAt = (...spots: JournalSpot[]) => vi.waitFor(() => {
    TestBed.tick();
    expect(history.way()).toEqual(wayTo(...spots));
    expect(entry()?.way ?? JOURNAL_START).toEqual(wayTo(...spots));
  });

  function openPage(): void {
    host = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    history = runInInjectionContext(host, () => new JournalHistory({ tabs: { open: tab, show }, closeFront }));
    TestBed.tick();
  }

  function goTo(...spots: JournalSpot[]): void {
    history.way.set(wayTo(...spots));
    TestBed.tick();
  }

  /** Back closes something. A browser is forward again only later, here with the next `historyGo(1)`. */
  async function backWithoutReturn(): Promise<void> {
    const forward = vi.spyOn(location, 'historyGo').mockImplementationOnce(() => undefined);
    location.back();
    await vi.waitFor(() => expect(forward).toHaveBeenCalledWith(1));
  }

  beforeEach(() => {
    tab.set('journal');
    show.mockClear();
    closeFront.mockReset().mockReturnValue(false);
    location = TestBed.inject(Location);
    location.go('/before');
    location.go('/screen', '', { navigationId: 4 });
    openPage();
  });

  it('leads back through the places, and then to what was before the page', async () => {
    goTo(start, people);
    goTo(start, people, page('silas'));
    expect(location.path()).toBe('/screen');
    expect(location.getState()).toMatchObject({ navigationId: 4 });

    location.back();
    await isAt(start, people);
    location.back();
    await isAt(start);
    location.back();
    await vi.waitFor(() => expect(location.path()).toBe('/before'));
  });

  it('goes back in the history with the Journal’s own Back, so that Forward leads on again', async () => {
    goTo(start, people);
    goTo(start, people, page('silas'));
    goTo(start);
    await isAt(start);

    location.historyGo(2);
    await isAt(start, people, page('silas'));
  });

  it('makes the way to a new page as it would have been from the start', async () => {
    goTo(start, people, page('new'));

    location.back();
    await isAt(start, people);
    location.back();
    await isAt(start);
  });

  it('puts a new page and its section in the place of the page where it was begun', async () => {
    goTo(start, page('inn'));
    goTo(start, people, page('new'));

    location.back();
    await isAt(start, people);
    location.back();
    await isAt(start);
  });

  it('is where the Journal’s own Back leads also after a jump, whatever the entry before is', async () => {
    goTo(start, people);
    goTo(start, people, page('silas'));
    goTo(start, { kind: 'section', section: 'maps' }, page('harbor'));
    goTo(start, { kind: 'section', section: 'maps' });
    await isAt(start, { kind: 'section', section: 'maps' });

    location.back();
    await isAt(start, people);
  });

  it('is at the same place after a reload, with the same ways back', async () => {
    goTo(start, people);
    goTo(start, people, page('silas'));
    host.destroy();
    openPage();
    expect(history.way()).toEqual(wayTo(start, people, page('silas')));

    location.back();
    await isAt(start, people);
  });

  it('keeps the tab in the entry, without a new one', async () => {
    goTo(start, people);
    tab.set('rules');
    TestBed.tick();
    expect(entry()).toMatchObject({ tab: 'rules', entriesBehind: 1 });
    host.destroy();
    openPage();
    expect(history.tabBefore).toBe('rules');

    location.back();
    await isAt(start);
    expect(show).toHaveBeenLastCalledWith('journal');
    location.forward();
    await isAt(start, people);
    expect(show).toHaveBeenLastCalledWith('rules');
  });

  it('leads back to another tab from where a place was opened, but only with the browser’s Back', async () => {
    tab.set('fight');
    TestBed.tick();
    tab.set('journal');
    goTo(start, page('map'));
    location.back();
    await isAt(start);
    expect(tab()).toBe('fight');

    location.forward();
    await isAt(start, page('map'));
    goTo(start);
    await isAt(start);
    expect(tab()).toBe('journal');
    expect(entry()?.tab).toBe('journal');
  });

  it('closes what lies over the place first, and stays', async () => {
    goTo(start, people);
    closeFront.mockReturnValueOnce(true);
    const moves = vi.fn();
    location.subscribe(moves);

    location.back();
    // Back, and forward again.
    await vi.waitFor(() => expect(moves).toHaveBeenCalledTimes(2));
    await isAt(start, people);
    location.back();
    await isAt(start);
  });

  it('writes a place that closing something led to once the browser is back', async () => {
    goTo(start, people);
    closeFront.mockImplementationOnce(() => {
      history.way.set(wayTo(start, people, page('silas')));
      return true;
    });

    await backWithoutReturn();
    TestBed.tick();
    location.historyGo(1);
    await isAt(start, people, page('silas'));
    location.back();
    await isAt(start, people);
    location.back();
    await isAt(start);
  });

  it('goes one place back with a second Back that comes before the browser is forward again', async () => {
    goTo(start, people);
    goTo(start, people, page('silas'));
    closeFront.mockReturnValueOnce(true);

    await backWithoutReturn();
    location.back();
    await isAt(start);
    location.historyGo(1);
    await isAt(start, people);
  });

  it('closes nothing when the Journal itself goes back', async () => {
    goTo(start, people);
    goTo(start);
    await isAt(start);

    expect(closeFront).not.toHaveBeenCalled();
  });
});
