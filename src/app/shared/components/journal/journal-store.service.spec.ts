import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalNewsItem, JournalStatus } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { gmJournalPage, journalEntry, journalIndex, journalPage } from '../../testing/journal-samples';
import { newsOf } from './journal-contents';
import { JournalConnection, JournalLive } from './journal-live.service';
import { JournalStore } from './journal-store.service';

describe('JournalStore', () => {
  const status = signal<JournalStatus | null>(null);
  const revision = computed(() => status()?.revision ?? null);
  const connection = signal<JournalConnection>('live');
  const checkSoon = vi.fn();
  /** Requests on their way, the newest last. */
  let lists: Subject<unknown>[];
  let pages: Subject<unknown>[];
  let seen: Subject<unknown>[];
  let store: JournalStore;

  const requests = (into: () => Subject<unknown>[]) => vi.fn(() => {
    const request = new Subject<unknown>();
    into().push(request);
    return request;
  });
  const journal = {
    getIndex: requests(() => lists),
    getPage: requests(() => pages),
    getGmIndex: requests(() => lists),
    getGmPage: requests(() => pages),
    markSeen: requests(() => seen),
  };
  const refuse = (request: Subject<unknown> | undefined, status: number) => request!.error(new HttpErrorResponse({ status }));

  const silas = journalEntry('silas');
  const inn = journalEntry('inn');

  /** A check is answered, whether or not anything has changed. */
  function check(next: string): void {
    status.set({ role: 'PLAYER', revision: next, hasNews: false });
    TestBed.tick();
  }

  /** The lists are here, and so is the page if one is given. */
  function show(pageId: string | null = null): void {
    store.use(7, { role: 'player' });
    store.open(pageId);
    lists[0].next(journalIndex([silas, inn]));
    check('r1');
    if (pageId) pages[0].next(journalPage(pageId));
  }

  beforeEach(() => {
    status.set(null);
    connection.set('live');
    [lists, pages, seen] = [[], [], []];
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        JournalStore,
        { provide: JournalService, useValue: journal },
        { provide: JournalLive, useValue: { typedLine: signal(null), status, revision, connection, checkSoon } },
      ],
    });
    store = TestBed.inject(JournalStore);
  });

  it('loads the lists and the page, and nothing again while nothing has changed', () => {
    show('silas');

    expect(store.index()?.pages).toHaveLength(2);
    expect(store.page()?.id).toBe('silas');
    expect([lists.length, pages.length]).toEqual([1, 1]);
  });

  it('loads both again after a change, and keeps the old ones on screen until then', () => {
    show('silas');
    check('r2');

    expect(store.page()?.title).toBe('Title of silas');
    lists[1].next(journalIndex([silas], { revision: 'r2' }));
    pages[1].next(journalPage('silas', { title: 'Old Silas' }));
    expect(store.page()?.title).toBe('Old Silas');
  });

  it('loads once more for a change that was noticed while the first lists were on their way', () => {
    store.use(7, { role: 'player' });
    check('r2');
    expect(lists).toHaveLength(1);

    lists[0].next(journalIndex([silas], { revision: 'r1' }));
    expect(lists).toHaveLength(2);
    lists[1].next(journalIndex([silas], { revision: 'r3' }));
    expect(lists).toHaveLength(2);
  });

  it('drops the late answer of a page that is no longer open', () => {
    show('silas');
    store.open('inn');
    const late = pages[1];
    store.open('silas');
    pages[2].next(journalPage('silas'));
    late.next(journalPage('inn'));

    expect(store.page()?.id).toBe('silas');
  });

  it('drops the late answer of older lists', () => {
    show();
    store.reload();
    store.reload();
    lists[2].next(journalIndex([silas], { revision: 'r3' }));
    lists[1].next(journalIndex([silas, inn], { revision: 'r2' }));

    expect(store.index()?.pages).toHaveLength(1);
  });

  describe('a page that is not there', () => {
    it('goes from the screen as soon as the lists no longer have it', () => {
      show('silas');
      check('r2');
      lists[1].next(journalIndex([inn], { revision: 'r2' }));

      expect(store.page()).toBeNull();
      expect(store.missing()).toEqual({ wasThere: true });
    });

    it('was there if the lists still have it', () => {
      show();
      store.open('silas');
      refuse(pages[0], 404);

      expect(store.missing()).toEqual({ wasThere: true });
    });

    it('was never there if this reader has not had it', () => {
      show();
      store.open('secret');
      refuse(pages[0], 404);

      expect(store.missing()).toEqual({ wasThere: false });
    });

    it('is forgotten when another one opens', () => {
      show();
      store.open('secret');
      refuse(pages[0], 404);
      store.open(null);

      expect(store.missing()).toBeNull();
    });

    it('is not asked for over and over if the lists go on having it', () => {
      show('silas');
      check('r2');
      lists[1].next(journalIndex([silas], { revision: 'r2' }));
      refuse(pages[1], 404);
      lists[2].next(journalIndex([silas], { revision: 'r2' }));

      expect([lists.length, pages.length]).toEqual([3, 2]);
    });
  });

  describe('when loading fails', () => {
    it('asks for the lists again with every check until a page taken back is gone', () => {
      show('silas');
      check('r2');
      refuse(lists[1], 502);
      expect([store.failed(), store.page()?.id]).toEqual(['journal', 'silas']);

      check('r2');
      refuse(lists[2], 502);
      check('r2');
      lists[3].next(journalIndex([inn], { revision: 'r2' }));

      expect([store.failed(), store.page(), store.missing()]).toEqual([null, null, { wasThere: true }]);
    });

    it('asks for the page again with every check until a part taken back is gone', () => {
      show('silas');
      check('r2');
      lists[1].next(journalIndex([silas], { revision: 'r2' }));
      refuse(pages[1], 502);
      expect(store.failed()).toBe('page');

      check('r2');
      lists[2].next(journalIndex([silas], { revision: 'r2' }));
      pages[2].next(journalPage('silas', { parts: [] }));

      expect([store.failed(), store.page()?.parts]).toEqual([null, []]);
    });

    it('asks once for each check when the first lists fail, not more often', () => {
      store.use(7, { role: 'player' });
      TestBed.tick();
      refuse(lists[0], 500);
      TestBed.tick();
      expect([store.failed(), lists.length]).toEqual(['journal', 1]);

      check('r1');
      refuse(lists[1], 500);
      TestBed.tick();
      expect(lists).toHaveLength(2);

      check('r1');
      lists[2].next(journalIndex([silas]));
      expect(store.failed()).toBeNull();
      check('r1');
      expect(lists).toHaveLength(3);
    });

    it.each(['lists', 'check'])('shows nothing any more once the Journal is gone, by the %s', by => {
      show('silas');
      if (by === 'lists') {
        check('r2');
        refuse(lists[1], 404);
      } else {
        connection.set('gone');
        TestBed.tick();
      }

      expect([store.index(), store.page(), store.isClosed()]).toEqual([null, null, true]);
    });
  });

  describe('what is new', () => {
    const news: JournalNewsItem = { pageId: 'silas', kind: 'PERSON', title: 'Silas', forYou: false };

    it('is over once the page was opened', () => {
      show();
      check('r2');
      lists[1].next(journalIndex([silas], { revision: 'r2', news: [news] }));
      store.open('silas');
      pages[0].next(journalPage('silas'));
      expect(journal.markSeen).toHaveBeenCalledWith(7, 'silas');
      seen[0].next(null);
      expect(lists).toHaveLength(3);
      lists[2].next(journalIndex([silas], { revision: 'r2' }));

      expect(newsOf(store.index()!)).toEqual([]);
      expect(pages).toHaveLength(1);
    });

    it('is asked for once, also if the page then still counts as new', () => {
      show();
      check('r2');
      lists[1].next(journalIndex([silas], { revision: 'r2', news: [news] }));
      store.open('silas');
      pages[0].next(journalPage('silas'));
      seen[0].next(null);
      lists[2].next(journalIndex([silas], { revision: 'r2', news: [news] }));

      expect([lists.length, pages.length, seen.length]).toEqual([3, 1, 1]);
    });

    it('does not keep the page from being loaded again after a change', () => {
      show();
      check('r2');
      lists[1].next(journalIndex([silas], { revision: 'r2', news: [news] }));
      store.open('silas');
      pages[0].next(journalPage('silas'));
      check('r3');
      seen[0].next(null);
      lists[3].next(journalIndex([silas], { revision: 'r3' }));

      expect(pages).toHaveLength(2);
    });

    it('needs no new lists for a page that was not new', () => {
      show('silas');
      seen[0].next(null);

      expect(lists).toHaveLength(1);
    });

    it('stays new when a GM looks at a player\'s Journal', () => {
      store.use(7, { role: 'player', as: 3 });
      store.open('silas');
      lists[0].next(journalIndex([silas]));
      pages[0].next(journalPage('silas'));

      expect(journal.getIndex).toHaveBeenCalledWith(7, 3);
      expect(journal.getPage).toHaveBeenCalledWith(7, 'silas', 3);
      expect(journal.markSeen).not.toHaveBeenCalled();
    });
  });

  it('does not wait for the slow check after an answer was lost', () => {
    checkSoon.mockReset();
    show('silas');
    check('r2');
    lists[1].error(new HttpErrorResponse({ status: 502 }));
    expect(checkSoon).toHaveBeenCalledTimes(1);

    check('r2');
    lists[2].next(journalIndex([silas], { revision: 'r2' }));
    pages[1].error(new HttpErrorResponse({ status: 502 }));
    expect(checkSoon).toHaveBeenCalledTimes(2);
  });

  it('goes by its own last check as another player, whose revision is never the GM\'s', () => {
    check('gm1');
    store.use(7, { role: 'player', as: 3 });
    lists[0].next(journalIndex([silas], { revision: 'p1' }));
    expect(lists).toHaveLength(1);

    check('gm2');
    expect(lists).toHaveLength(2);
  });

  it('asks at the GM\'s addresses for the GM', () => {
    store.use(7, { role: 'gm' });
    store.open('silas');
    lists[0].next(journalIndex([silas]));

    expect(journal.getGmIndex).toHaveBeenCalledWith(7);
    expect(journal.getGmPage).toHaveBeenCalledWith(7, 'silas');
  });

  describe('when a page was saved', () => {
    const saved = gmJournalPage('silas', { parts: [{ id: 'x1', text: 'Saved', audience: { kind: 'GM' } }] });

    it('shows it at once, then loads all again, and drops an older answer', () => {
      show('silas');
      check('r2');
      lists[1].next(journalIndex([silas, inn], { revision: 'r2' }));
      store.showSaved(saved, true);
      pages[1].next(journalPage('silas'));

      expect(store.page()).toBe(saved);
      expect(lists).toHaveLength(3);
    });

    it('opens a new one before the lists have it', () => {
      show();
      store.showSaved(saved, true);
      store.open('silas');

      expect(store.page()).toBe(saved);
      expect(store.missing()).toBeNull();
    });

    it('does the same with a pin of the open map', () => {
      const pin = { id: 'p1', x: 0, y: 0, sign: 'STAR' as const, audience: { kind: 'GM' as const } };
      show('silas');
      store.showSaved(saved, true);
      const pins = () => (store.page() as typeof saved).pins.map(({ id, label }) => [id, label]);
      store.showPin('silas', 'p1', pin);
      expect(pins()).toEqual([['p1', undefined]]);
      store.showPin('silas', 'p1', { ...pin, label: 'The inn' });
      store.showPin('inn', 'p2', { ...pin, id: 'p2' });
      expect(pins()).toEqual([['p1', 'The inn']]);
      store.showPin('silas', 'p1', null);
      expect(pins()).toEqual([]);
    });

    it('leaves the open page alone if the user has gone elsewhere', () => {
      show('inn');
      store.showSaved(saved, false);

      expect(store.page()?.id).toBe('inn');
      expect(lists).toHaveLength(2);
    });
  });
});
