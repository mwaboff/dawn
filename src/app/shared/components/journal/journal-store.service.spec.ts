import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalNewsItem } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { journalEntry, journalIndex, journalPage } from '../../testing/journal-samples';
import { newsOf } from './journal-contents';
import { JournalConnection, JournalLive } from './journal-live.service';
import { JournalStore } from './journal-store.service';

describe('JournalStore', () => {
  const revision = signal<string | null>(null);
  const connection = signal<JournalConnection>('live');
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

  function becomes(next: string): void {
    revision.set(next);
    TestBed.tick();
  }

  /** The lists are here, and so is the page if one is given. */
  function show(pageId: string | null = null): void {
    store.use(7, { role: 'player' });
    store.open(pageId);
    lists[0].next(journalIndex([silas, inn]));
    becomes('r1');
    if (pageId) pages[0].next(journalPage(pageId));
  }

  beforeEach(() => {
    revision.set(null);
    connection.set('live');
    [lists, pages, seen] = [[], [], []];
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        JournalStore,
        { provide: JournalService, useValue: journal },
        { provide: JournalLive, useValue: { revision, connection } },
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
    becomes('r2');

    expect(store.page()?.title).toBe('Title of silas');
    lists[1].next(journalIndex([silas], { revision: 'r2' }));
    pages[1].next(journalPage('silas', { title: 'Old Silas' }));
    expect(store.page()?.title).toBe('Old Silas');
  });

  it('compares again when a change was noticed while the first lists were on their way', () => {
    store.use(7, { role: 'player' });
    becomes('r2');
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
    becomes('r2');
    becomes('r3');
    lists[2].next(journalIndex([silas], { revision: 'r3' }));
    lists[1].next(journalIndex([silas, inn], { revision: 'r2' }));

    expect(store.index()?.pages).toHaveLength(1);
  });

  describe('a page that is not there', () => {
    it('goes from the screen as soon as the lists no longer have it', () => {
      show('silas');
      becomes('r2');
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
  });

  describe('when loading fails', () => {
    it('says which, and tries again when the connection is back', () => {
      show();
      store.open('silas');
      refuse(pages[0], 500);
      expect(store.failed()).toBe('page');

      connection.set('failing');
      TestBed.tick();
      connection.set('live');
      TestBed.tick();
      lists[1].next(journalIndex([silas]));
      pages[1].next(journalPage('silas'));
      expect(store.failed()).toBeNull();
    });

    it('does not hammer a server that answers but fails', () => {
      store.use(7, { role: 'player' });
      TestBed.tick();
      refuse(lists[0], 500);
      TestBed.tick();

      expect(store.failed()).toBe('journal');
      expect(lists).toHaveLength(1);
    });

    it.each(['lists', 'check'])('shows nothing any more once the Journal is gone, by the %s', by => {
      show('silas');
      if (by === 'lists') {
        becomes('r2');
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
      becomes('r2');
      lists[1].next(journalIndex([silas], { revision: 'r2', news: [news] }));
      store.open('silas');
      pages[0].next(journalPage('silas'));
      expect(journal.markSeen).toHaveBeenCalledWith(7, 'silas');
      seen[0].next(null);
      lists[2].next(journalIndex([silas], { revision: 'r2' }));

      expect(newsOf(store.index()!)).toEqual([]);
      expect(pages).toHaveLength(1);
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

  it('goes by its own last check as another player, whose revision is never the GM\'s', () => {
    becomes('gm1');
    store.use(7, { role: 'player', as: 3 });
    lists[0].next(journalIndex([silas], { revision: 'p1' }));
    expect(lists).toHaveLength(1);

    becomes('gm2');
    expect(lists).toHaveLength(2);
  });

  it('asks at the GM\'s addresses for the GM', () => {
    store.use(7, { role: 'gm' });
    store.open('silas');
    lists[0].next(journalIndex([silas]));

    expect(journal.getGmIndex).toHaveBeenCalledWith(7);
    expect(journal.getGmPage).toHaveBeenCalledWith(7, 'silas');
  });
});
