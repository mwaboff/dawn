import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { GmJournalPage, JournalIndex, JournalPage, JournalPageKind, JournalPageSummary, JournalTable, JournalTableNote } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { FakeJournalLive, fakeJournalLive } from '../../../testing/fake-journal-live';
import { journalEntry, journalIndex, journalPage } from '../../../testing/journal-samples';
import { LAPTOP, PHONE, button } from '../../../testing/journal-screen';
import { installResizeObserverStub } from '../../../testing/resize-observer.stub';
import { JournalLive } from '../journal-live.service';
import { JOURNAL_START, JournalWay } from '../journal-place';
import { JournalSource } from '../journal-store.service';
import { JournalCovers, JournalView } from './journal-view';
import { GameTable } from '../table/game-table.service';

@Component({
  imports: [JournalView],
  template: `
    <app-journal-view [campaignId]="7" [source]="source()" [outside]="outside()" [notes]="hasNotes() ? { content: notes, isEmpty: areNotesEmpty(), mark: 'Not saved' } : undefined"
      [(way)]="way" (left)="left()" (covers)="covers = $event" />
    <ng-template #notes>The GM's own notes <textarea></textarea></ng-template>
  `,
})
class Host {
  readonly source = signal<JournalSource>({ role: 'player' });
  readonly outside = signal<string | null>('Sheet');
  readonly hasNotes = signal(false);
  readonly areNotesEmpty = signal(false);
  readonly way = signal<JournalWay>(JOURNAL_START);
  readonly left = vi.fn();
  covers?: JournalCovers;
}

describe('JournalView', () => {
  let live: FakeJournalLive;
  let index: JournalIndex;
  let pages: Record<string, Partial<JournalPage | GmJournalPage>>;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;

  const notFound = () => throwError(() => new HttpErrorResponse({ status: 404 }));
  const getPage = (_: number, id: string) => (pages[id] ? of(journalPage(id, pages[id] as Partial<JournalPage>)) : notFound());
  const journal = {
    getIndex: vi.fn(() => of(index)),
    getTable: vi.fn((): Observable<JournalTable> => of({ lines: [] })),
    getGmIndex: vi.fn(() => of({ isEnded: true, npcs: [], players: [], nextSessionNumber: 1, ...index })),
    getPage: vi.fn(getPage),
    getGmPage: vi.fn(getPage),
    markSeen: vi.fn(() => of(undefined)),
    pictureUrl: (_: number, id: string, size?: string) => `/pictures/${id}${size ?? ''}`,
  };

  const silas = journalEntry('silas', { title: 'Silas', summary: 'Runs the inn' });
  const inn = journalEntry('inn', { title: 'The inn', kind: 'PLACE' });
  const flood = journalEntry('flood', { title: 'The flood', kind: 'SESSION', session: { number: 5, date: '2026-12-01', running: false } });
  const tonight = journalEntry('s6', { title: 'Session 6', kind: 'SESSION', session: { number: 6, running: true } });
  const upright = { id: 'face', width: 400, height: 500 };

  const all = (selector: string) => Array.from(host.querySelectorAll<HTMLElement>(selector));
  const one = (selector: string) => host.querySelector<HTMLElement>(selector);
  const words = (selector: string) => all(selector).map(element => element.textContent!.trim());
  const main = () => one('.main')!;
  const openAt = (pageId: string) => (host: Host) => host.way.set({ at: { kind: 'page', pageId }, trail: [] });

  async function render(width: number, setUp: (host: Host) => void = () => undefined): Promise<void> {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    fixture = TestBed.createComponent(Host);
    setUp(fixture.componentInstance);
    host = fixture.nativeElement;
    document.body.append(host);
    await fixture.whenStable();
  }

  async function press(text: string, within: ParentNode = host): Promise<void> {
    button(text, within).click();
    await fixture.whenStable();
  }

  async function change(change: () => void): Promise<void> {
    change();
    live.hear({ role: 'PLAYER' });
    await fixture.whenStable();
  }

  beforeEach(() => {
    live = fakeJournalLive();
    index = journalIndex([flood, silas, inn]);
    pages = { silas: { title: 'Silas' }, inn: { title: 'The inn', kind: 'PLACE' }, flood: { ...flood }, s6: { ...tonight } };
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user: signal({ id: 3 }) } },
        { provide: JournalService, useValue: journal },
        GameTable,
        { provide: JournalLive, useValue: live },
      ],
    });
  });

  afterEach(() => {
    host.remove();
    // jsdom has none, so there is nothing to restore.
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    vi.restoreAllMocks();
  });

  describe('what is on the table', () => {
    const onTable = (pageId: string, since = '1'): JournalTableNote => ({ pageId, kind: 'PERSON', title: `Title of ${pageId}`, since });
    let contents: JournalTable;
    const says = async (table?: JournalTableNote, loads: JournalTable = contents) => {
      contents = loads;
      live.hear({ role: 'PLAYER', table });
      await fixture.whenStable();
    };
    const shows = (pageId: string): JournalTable => ({ ...contents, page: journalPage(pageId) });
    const atTable = (host: Host) => host.way.set({ at: { kind: 'table' }, trail: [] });

    beforeEach(() => {
      localStorage.clear();
      contents = { lines: [], fear: { value: 7, max: 12 } };
      journal.getTable.mockReset().mockImplementation(() => of(contents));
    });

    it('is a line at the foot of a phone, which opens it, and nothing is loaded for it before', async () => {
      await render(PHONE);
      await says(onTable('silas'), shows('silas'));
      expect(one('.foot')!.textContent).toContain('Title of silas');
      expect(journal.getTable).not.toHaveBeenCalled();
      await press('On the table');

      expect(one('app-journal-table-view')!.textContent).toContain('Text of silas');
      expect(one('app-journal-table-view')!.textContent).toContain('Fear 7');
      expect(one('.foot')).toBeNull();
      await press('Journal');
      expect(one('.foot')).not.toBeNull();
    });

    it('draws a big picture over a page, but leaves a map to the page itself, with all that belongs there', async () => {
      await render(PHONE, atTable);
      await says(onTable('silas'), { ...contents, page: journalPage('silas', { picture: upright }) });
      const view = () => one('app-journal-table-view')!;
      expect(view().querySelectorAll('img')).toHaveLength(1);
      expect(view().querySelector('app-journal-page-view img')).toBeNull();
      expect(view().querySelector('app-journal-page-view app-journal-player-fear')).not.toBeNull();

      await says(onTable('map', '2'), { ...contents, page: journalPage('map', { kind: 'MAP', picture: upright }) });
      expect(view().querySelector('.picture')).toBeNull();
      expect(view().querySelector('app-journal-page-view img')).not.toBeNull();
      expect(view().querySelector('app-journal-page-view app-journal-player-fear')).not.toBeNull();
    });

    describe('as a map', () => {
      const pins = [{ id: 'p1', x: .5, y: .5, label: 'The inn', sign: 'INN' as const, forYou: false, link: { id: 'inn', kind: 'PLACE' as const, title: 'The inn' } }];
      const map = (): JournalTable => ({ ...contents, page: journalPage('map', { kind: 'MAP', picture: upright, pins }) });

      it('has the whole width, beside the last lines where there is room for them', async () => {
        await render(LAPTOP, atTable);
        await says(onTable('map'), map());
        expect([...one('.journal')!.classList]).toEqual(expect.arrayContaining(['has-map', 'has-rail']));
        expect(main().classList).toContain('is-map');

        await says(onTable('silas', '2'), shows('silas'));
        expect(one('.journal')!.classList).not.toContain('has-map');
        expect(main().classList).not.toContain('is-map');
      });

      it('leads to the page of a pin and back to the table', async () => {
        await render(PHONE, atTable);
        await says(onTable('map'), map());
        one('[data-pin="p1"]')!.click();
        await fixture.whenStable();
        document.querySelector<HTMLElement>('.popover .btn--primary')!.click();
        await fixture.whenStable();
        expect(main().textContent).toContain('Text of inn');

        await press('Back to');
        expect(one('app-journal-table-view app-journal-map-view')).not.toBeNull();
      });

      it.each([
        ['a player', { role: 'player' }, 'Point at the map'],
        ['a GM who sees it as one', { role: 'player', as: 3 }, 'Move the map'],
      ] as [string, JournalSource, string][])('is for %s to: %#', async (_, source, words) => {
        await render(PHONE, host => {
          host.source.set(source);
          atTable(host);
        });
        await says(onTable('map'), map());

        expect(one('app-journal-map-aim button')!.getAttribute('aria-label')).toBe(words);
      });
    });

    it('opens the picture of a page on the whole screen', async () => {
      await render(PHONE, atTable);
      await says(onTable('silas'), { ...contents, page: journalPage('silas', { picture: upright }) });
      one('app-journal-table-view .picture button')!.click();
      await fixture.whenStable();

      expect(document.querySelector('app-journal-picture-viewer')).not.toBeNull();
    });

    it('is a column where there is room, with the last lines and the Fear', async () => {
      await render(LAPTOP);
      await says(onTable('silas'), { ...shows('silas'), lines: [{ id: 'l1', text: 'The bell rang', live: false }] as JournalTable['lines'] });

      expect(one('.foot')).toBeNull();
      expect(one('app-journal-table-rail')!.textContent).toContain('Title of silas');
      expect(one('app-journal-table-rail')!.textContent).toContain('The bell rang');
      await press('Title of silas');
      expect(one('app-journal-table-view')!.textContent).toContain('Text of silas');
      expect(one('app-journal-table-view')!.textContent).not.toContain('The bell rang');
    });

    it('has no lines in the column beside the session that they are from', async () => {
      index = journalIndex([tonight, silas]);
      pages['s6'] = { ...tonight, lines: [{ id: 'l1', text: 'The bell rang', live: false }] } as Partial<JournalPage>;
      await render(LAPTOP);
      await says(onTable('silas'), { ...shows('silas'), lines: [{ id: 'l1', text: 'The bell rang', live: false }] as JournalTable['lines'] });
      expect(one('app-journal-table-rail')!.textContent).toContain('The bell rang');

      await press('Tonight', one('app-journal-list')!);
      expect(one('app-journal-table-rail')!.textContent).toContain('Title of silas');
      expect(one('app-journal-table-rail')!.textContent).not.toContain('The bell rang');
      expect(main().textContent).toContain('The bell rang');

      await says(undefined, { lines: contents.lines });
      expect(one('app-journal-table-rail')).toBeNull();
    });

    describe('with the last lines', () => {
      const lines = ['It rained', 'The bell rang', 'The gate stood open'].map((text, i) => ({ id: `l${i}`, text, live: false })) as JournalTable['lines'];
      const shown = () => words('app-journal-last-lines app-journal-line-text');

      it.each([
        ['PERSON', ['It rained', 'The bell rang', 'The gate stood open']],
        ['MAP', ['The gate stood open']],
        ['PICTURE', ['The gate stood open']],
      ] as [JournalPageKind, string[]][])('has all of them below a page, and only the newest below a map or a picture: %s', async (kind, expected) => {
        await render(PHONE, atTable);
        await says({ ...onTable('silas'), kind }, { ...contents, page: journalPage('silas', { kind, picture: upright }), lines });

        expect(shown()).toEqual(expected);
      });

      it('has all of them in the column, also beside a map', async () => {
        await render(LAPTOP, atTable);
        await says({ ...onTable('silas'), kind: 'MAP' }, { ...contents, page: journalPage('silas', { kind: 'MAP', picture: upright }), lines });

        expect(shown()).toEqual(['It rained', 'The bell rang', 'The gate stood open']);
      });

      it.each([['on the table', PHONE], ['in the column', LAPTOP]])('gives a picture in a line its own shape %s', async (_, width) => {
        await render(width, atTable);
        await says(onTable('silas'), { ...shows('silas'), lines: [{ ...lines[0], text: '![A face](picture:face)' }], pictures: [upright] });

        expect(one('app-journal-last-lines app-journal-picture')!.style.getPropertyValue('--shape')).toBe('0.8');
      });
    });

    it('has no column while there is nothing for it', async () => {
      await render(LAPTOP);
      await says(undefined, { lines: [] });

      expect(one('app-journal-table-rail')).toBeNull();
    });

    it('pulls nobody away from what they read', async () => {
      await render(PHONE);
      await press('People');
      await press('Silas');
      await says(onTable('inn'), shows('inn'));

      expect(main().textContent).toContain('Text of silas');
    });

    it('goes to the next page by itself, from its top, and is empty at once when that is taken back', async () => {
      await render(PHONE, atTable);
      await says(onTable('silas'), shows('silas'));
      main().scrollTo = vi.fn() as never;
      await says(onTable('inn', '2'), shows('inn'));
      expect(main().textContent).toContain('Text of inn');
      expect(main().textContent).not.toContain('Text of silas');
      expect(main().scrollTo).toHaveBeenCalledWith({ top: 0 });

      journal.getTable.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      await says();
      expect(main().textContent).not.toContain('Text of inn');
      expect(main().textContent).toContain('Nothing is on the table.');
    });

    describe('and new', () => {
      const isNew = (pageId: string, forYou = false) => {
        index = journalIndex([silas, inn].map(entry => (entry.id === pageId ? { ...entry, isNew: true, forYou } : { ...entry, forYou: false })), {
          news: [{ pageId, kind: 'PERSON', title: pageId, forYou: false }],
        });
      };

      const lists = () => ({ ...index, revision: live.revision() ?? 'r1' });

      beforeEach(() => {
        journal.markSeen.mockClear();
        // It ends at some time, or a page that is marked again and again would never.
        journal.getIndex.mockClear().mockImplementation(() => (journal.getIndex.mock.calls.length < 9 ? of(lists()) : NEVER));
      });

      afterEach(() => void journal.getIndex.mockImplementation(() => of(index)));

      it('has been seen as soon as somebody looks, and so has the next page', async () => {
        isNew('silas');
        await render(PHONE);
        await says(onTable('silas'), shows('silas'));
        expect(journal.markSeen).not.toHaveBeenCalled();
        await press('On the table');
        expect(journal.markSeen.mock.calls).toEqual([[7, 'silas']]);

        isNew('inn');
        await says(onTable('inn', '2'), shows('inn'));
        expect(journal.markSeen.mock.calls).toEqual([[7, 'silas'], [7, 'inn']]);
      });

      it('is marked once, also if it still counts as new afterwards', async () => {
        isNew('silas');
        await render(PHONE, atTable);
        // What is loaded after it was marked is another object, and says the same.
        await says(onTable('silas'), shows('silas'));

        expect(journal.getIndex).toHaveBeenCalledTimes(3);
        expect(journal.markSeen).toHaveBeenCalledOnce();
      });

      it('stays new if there is something for some on it, which is not on the table, also if that is no news', async () => {
        isNew('silas', true);
        await render(PHONE, atTable);
        await says(onTable('silas'), shows('silas'));

        expect(journal.markSeen).not.toHaveBeenCalled();
      });

      it.each([
        ['stays new if this player got something for some meanwhile', true, []],
        ['has been seen if they got nothing', false, [[7, 'silas']]],
      ])('waits for the new lists if the page is here before them, as on a phone that wakes up, and %s', async (_, forYou, marked) => {
        isNew('silas');
        await render(PHONE, atTable);
        await says();
        const late = new Subject<JournalIndex>();
        journal.getIndex.mockReturnValueOnce(late);
        await says(onTable('silas'), shows('silas'));
        expect(main().textContent).toContain('Text of silas');
        expect(journal.markSeen).not.toHaveBeenCalled();

        isNew('silas', forYou);
        late.next(lists());
        await fixture.whenStable();
        expect(journal.markSeen.mock.calls).toEqual(marked);
      });

      it.each([
        ['are from after a change that no check has heard of', () => of({ ...lists(), revision: 'later' }), 'later'],
        ['could not be loaded', () => throwError(() => new HttpErrorResponse({ status: 0 })), undefined],
      ])('has been seen after the next check if the lists %s', async (_, answer, next) => {
        isNew('silas');
        await render(PHONE, atTable);
        await says();
        journal.getIndex.mockImplementationOnce(answer);
        await says(onTable('silas'), shows('silas'));
        expect(journal.markSeen).not.toHaveBeenCalled();

        live.hear({ role: 'PLAYER', table: onTable('silas'), revision: next ?? live.revision()! });
        await fixture.whenStable();
        expect(journal.markSeen).toHaveBeenCalledWith(7, 'silas');
      });

      it('is not marked if it is not new', async () => {
        isNew('inn');
        await render(PHONE, atTable);
        await says(onTable('silas'), shows('silas'));

        expect(journal.markSeen).not.toHaveBeenCalled();
      });

      it('stays new in the column beside another page, where only its picture is', async () => {
        isNew('silas');
        await render(LAPTOP);
        await says(onTable('silas'), shows('silas'));

        expect(one('app-journal-table-rail')!.textContent).toContain('Title of silas');
        expect(journal.markSeen).not.toHaveBeenCalled();
      });
    });

    it('is loaded again when it changes, and with each answer after it could not be loaded', async () => {
      await render(PHONE, atTable);
      journal.getTable.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      await says(onTable('silas'), shows('silas'));
      expect(main().textContent).toContain('Couldn’t load the table.');

      live.status.set({ ...live.status()! });
      await fixture.whenStable();
      expect(main().textContent).toContain('Text of silas');
      expect(main().textContent).not.toContain('Couldn’t load the table.');
      live.status.set({ ...live.status()! });
      await fixture.whenStable();
      expect(journal.getTable).toHaveBeenCalledTimes(2);
    });

    it('has nothing left of what was there when somebody comes back, until the answer is here', async () => {
      await render(PHONE);
      await says(onTable('silas'), shows('silas'));
      await press('On the table');
      expect(main().textContent).toContain('Text of silas');
      await press('Journal');
      journal.getTable.mockReturnValue(NEVER);
      await press('On the table');

      expect(main().textContent).not.toContain('Text of silas');
      expect(main().textContent).toContain('Loading');
    });

    it('is known once it was looked at, so that the sheets don\'t say it again', async () => {
      await render(PHONE);
      await says(onTable('silas', 'today'), shows('silas'));
      expect(localStorage.getItem('oh-sheet:journal-table:3:7')).toBeNull();
      await press('On the table');

      expect(localStorage.getItem('oh-sheet:journal-table:3:7')).toContain('today');
    });

    it('leaves the Fear at the foot of a phone when nothing is shown', async () => {
      index = { ...index, fear: { value: 4, max: 12 } };
      await render(PHONE);

      expect(one('.foot')!.textContent).toContain('Fear 4');
      index = { ...index, fear: undefined };
      await says();
      expect(one('.foot')).toBeNull();
    });

    it('is still said below another page that is open and lies there itself', async () => {
      await render(PHONE, openAt('silas'));
      await says(onTable('silas'));

      expect(one('.foot')!.textContent).toContain('Title of silas');
    });

    it('is not said below a map that is open and lies there itself', async () => {
      index = journalIndex([silas, journalEntry('harbor', { title: 'The harbor', kind: 'MAP' })]);
      pages['harbor'] = { title: 'The harbor', kind: 'MAP' };
      await render(PHONE, openAt('harbor'));
      await says(onTable('silas'));
      expect(one('.foot')).not.toBeNull();

      await says(onTable('harbor', '2'));
      expect(one('.foot')).toBeNull();
      openAt('silas')(fixture.componentInstance);
      await fixture.whenStable();
      expect(one('.foot')).not.toBeNull();
    });

    it('is nothing for a GM to look at, who has the page', async () => {
      await render(PHONE, host => {
        host.source.set({ role: 'gm' });
        atTable(host);
      });
      await says(onTable('silas'));

      expect(one('app-journal-table-view')).toBeNull();
      expect(one('app-journal-list')).not.toBeNull();
      expect(journal.getTable).not.toHaveBeenCalled();
    });
  });

  describe('on a phone', () => {
    it('shows one thing at a time and leads back by name', async () => {
      await render(PHONE);
      expect(words('app-journal-list app-journal-row')).toEqual(['Sessions', 'People', 'Places']);

      await press('People');
      expect(one('app-journal-list')).toBeNull();
      expect(one('h1')!.textContent).toBe('People');
      await press('Silas');
      expect(one('.back__label')!.textContent).toBe('People');
      expect(main().textContent).toContain('Text of silas');

      await press('People');
      expect(one('app-journal-section-view')).not.toBeNull();
    });

    it('takes the focus along, and finds the old scroll place again', async () => {
      await render(PHONE);
      main().scrollTop = 120;
      await press('People');
      expect(document.activeElement).toBe(main());
      expect(main().scrollTop).toBe(0);

      await press('Journal');
      expect(main().scrollTop).toBe(120);
    });

    it('goes back to what was before the Journal', async () => {
      await render(PHONE);
      await press('Sheet');

      expect(fixture.componentInstance.left).toHaveBeenCalledOnce();
    });

    it('tells the host when something open needs the rows above', async () => {
      await render(PHONE);
      expect(fixture.componentInstance.covers).toBe('none');

      await press('People');
      expect(fixture.componentInstance.covers).toBe('top');
    });
  });

  describe('with room for the list', () => {
    it('keeps the list beside the page, with the section open', async () => {
      await render(LAPTOP);
      await press('People');
      await press('Silas');

      expect(words('.thing')).toEqual(['Silas']);
      expect(one('.thing')!.getAttribute('aria-current')).toBe('page');
      expect(one('.main h1')!.textContent).toBe('Silas');
      expect(fixture.componentInstance.covers).toBe('none');
    });

    it('folds the open section away on another tap, and leaves it so when something changes', async () => {
      await render(LAPTOP);
      await press('People');
      await press('People');
      expect(all('.thing')).toHaveLength(0);

      await change(() => (index = { ...index, pages: [...index.pages] }));
      expect(all('.thing')).toHaveLength(0);
    });
  });

  describe('a player\'s start', () => {
    const news = [{ pageId: 'silas', partId: 'debt', kind: 'PERSON' as const, title: 'Silas', forYou: true }];
    const lastTime = { id: 'flood', title: 'The flood', session: flood.session!, excerpt: 'The river took the road.' };

    it('has what is new, last time and then the sections', async () => {
      index = journalIndex([flood, { ...silas, isNew: true }, inn], { news, lastTime });
      await render(PHONE);

      expect(words('app-journal-start-view app-journal-row')).toEqual(['SilasNot everyone has thisNew']);
      expect(one('.last')!.textContent).toContain('The river took the road.');
      expect(words('app-journal-list app-journal-row')).toEqual(['Sessions', 'PeopleNew', 'Places']);
    });

    it('says nothing about who has it at news for everyone', async () => {
      index = journalIndex([inn], { news: [{ pageId: 'inn', kind: 'PLACE', title: 'The inn', forYou: false }] });
      await render(PHONE);

      expect(words('app-journal-start-view app-journal-row')).toEqual(['The innNew']);
    });

    it('says at "Tonight" that something is new there, and not a second time under "New"', async () => {
      index = journalIndex([{ ...tonight, isNew: true }, silas], { news: [{ pageId: 's6', kind: 'SESSION', title: 'Session 6', forYou: false }] });
      await render(PHONE);
      expect(words('app-journal-row').filter(row => row.includes('Session 6'))).toEqual(['TonightSession 6New']);
    });

    it('puts tonight first while a session runs', async () => {
      index = journalIndex([tonight, flood, silas], { news, lastTime });
      await render(PHONE);

      expect(words('app-journal-row .label')).toEqual(['Tonight', 'SilasNot everyone has this', 'Last time', 'Sessions', 'People']);
      expect(words('app-journal-row .note')).toEqual(['Session 6', 'The flood']);
    });

    it('opens news at the part that is new', async () => {
      const scrollIntoView = vi.fn();
      Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scrollIntoView, configurable: true });
      index = journalIndex([silas], { news });
      pages['silas'] = { parts: [{ id: 'old', text: 'Old', forYou: false }, { id: 'debt', heading: 'A debt', text: 'New', forYou: true }] };
      await render(PHONE);
      await press('Silas');

      expect(scrollIntoView.mock.contexts[0]).toBe(one('[data-part="debt"]'));
      expect(one('.is-target h2')!.textContent).toBe('A debt');

      await change(() => undefined);
      expect(scrollIntoView).toHaveBeenCalledOnce();
    });

    it('says that nothing has been shared yet, and still has the characters', async () => {
      index = journalIndex([], { characters: [{ sheetId: 12, name: 'Maren', level: 3 }] });
      await render(PHONE);

      expect(main().textContent).toContain('Your GM hasn’t shared anything yet.');
      expect(words('app-journal-row')).toEqual(['Characters']);
    });

    it('has the name of the campaign beside the list if nothing is new', async () => {
      await render(LAPTOP);

      expect(one('.main h1')!.textContent).toBe('The Long Road');
      expect(main().textContent).toContain('Nothing new.');
    });
  });

  describe('a section', () => {
    it('has rows with one line each as long as nothing in it has a picture', async () => {
      await render(PHONE);
      await press('People');

      expect(words('.row')).toEqual(['SilasRuns the inn']);
    });

    it('has cards as soon as one has, with the first letter for the others', async () => {
      index = journalIndex([{ ...silas, picture: upright }, journalEntry('tobb', { title: 'Tobb' })]);
      await render(PHONE);
      await press('People');

      expect(one('.card img')!.getAttribute('src')).toBe('/pictures/facesmall');
      expect(one('span.card__picture')!.textContent).toBe('T');
    });

    it('goes back to rows if the only picture cannot be loaded', async () => {
      index = journalIndex([{ ...silas, picture: upright }]);
      await render(PHONE);
      await press('People');
      one('.card img')!.dispatchEvent(new Event('error'));
      await fixture.whenStable();

      expect(all('.row')).toHaveLength(1);
    });

    it('numbers the sessions, unless their title does it', async () => {
      index = journalIndex([flood, journalEntry('s1', { kind: 'SESSION', title: 'Session 1', session: { number: 1, running: false } })]);
      await render(PHONE);
      await press('Sessions');

      expect(words('.name')).toEqual(['5. The flood', 'Session 1']);
    });

    it('opens the sheet of a character without a page', async () => {
      index = journalIndex([silas], { characters: [{ sheetId: 12, name: 'Maren', level: 3 }] });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      await render(PHONE);
      await press('Characters');
      await press('Maren');

      expect(navigate).toHaveBeenCalledWith('/character/12');
    });
  });

  it.each([['the section', PHONE, '.row'], ['the list', LAPTOP, '.thing']])(
    'keeps the focus on a character without a page in %s when something changes', async (_, width, row) => {
      const withMaren = (...pages: JournalPageSummary[]) => journalIndex(pages, { characters: [{ sheetId: 12, name: 'Maren', level: 3 }] });
      index = withMaren(silas);
      await render(width);
      await press('Characters');
      const maren = one(row)!;
      maren.focus();

      await change(() => (index = withMaren(silas, inn)));

      expect(document.activeElement).toBe(maren);
    });

  it.each([['PERSON', 'People', '.card'], ['HISTORY', 'History', '.row']] as const)('marks for a player what not everyone has in the list of a section: %s', async (kind, section, entry) => {
    index = journalIndex([{ ...silas, kind, picture: upright, forYou: true }, { ...inn, kind }]);
    await render(PHONE);
    await press(section);

    expect(all(entry).map(button => [button.classList.contains('is-for-some'), button.textContent!.includes('Not everyone has this')])).toEqual([[true, true], [false, false]]);
  });

  describe('a page', () => {
    const openSilas = (host: Host) => host.way.set({ at: { kind: 'page', pageId: 'silas' }, trail: [] });

    it('says at the part that not everyone has it, if the page is for everyone', async () => {
      pages['silas'] = { parts: [{ id: 'a', text: 'All', forYou: false }, { id: 'b', text: 'Secret', forYou: true }] };
      await render(PHONE, openSilas);

      expect(words('.part--for-some .for-you')).toEqual(['Not everyone has this']);
      expect(words('.about')).toEqual([]);
    });

    it('says it once at the title, if the page is not for everyone', async () => {
      pages['silas'] = { forYou: true, parts: [{ id: 'b', text: 'Secret', forYou: true }] };
      await render(PHONE, openSilas);

      expect(words('.about')).toEqual(['Not everyone has this']);
      expect(all('.part--for-some')).toHaveLength(0);
    });

    it('follows links in the text and under "Mentioned in"', async () => {
      pages['silas'] = {
        parts: [{ id: 'a', text: 'Keeps [the old house](page:inn).', forYou: false }],
        mentionedIn: [{ id: 'flood', kind: 'SESSION', title: 'The flood' }],
      };
      await render(PHONE, openSilas);
      await press('The flood');
      expect(one('h1')!.textContent).toBe('The flood');
      expect(words('.about')).toEqual(['Session 5, December 1']);

      await press('Silas');
      await press('the old house');
      expect(one('h1')!.textContent).toBe('The inn');
    });

    it('puts an upright picture beside the title, a wide one above it, and keeps the place of one it cannot load', async () => {
      pages['silas'] = { picture: upright };
      pages['inn'] = { picture: { ...upright, height: 200 } };
      await render(LAPTOP, openSilas);
      expect(one('.portrait')).not.toBeNull();

      await press('Places');
      await press('The inn', main());
      expect(one('.banner')).not.toBeNull();
      one('.banner img')!.dispatchEvent(new Event('error'));
      await fixture.whenStable();
      expect(one('.banner')!.textContent).toContain('This picture is missing.');
    });

    it('shows all of a picture that is a page', async () => {
      pages['inn'] = { kind: 'PICTURE', picture: upright };
      await render(LAPTOP, host => host.way.set({ at: { kind: 'page', pageId: 'inn' }, trail: [] }));

      expect(one('.whole')).not.toBeNull();
      expect(one('.portrait')).toBeNull();
    });

    it('has the pictures in its texts in their own shape, and the title of the page for its own picture', async () => {
      pages['silas'] = { picture: upright, pictures: [{ id: 'map', width: 300, height: 100 }], parts: [{ id: 'a', text: '![](picture:map)', forYou: false }] };
      await render(LAPTOP, openSilas);

      expect(one('.portrait img')!.getAttribute('alt')).toBe('Title of silas');
      expect(one('app-journal-text app-journal-picture')!.style.getPropertyValue('--shape')).toBe('3');
      expect(one('app-journal-text app-journal-picture')!.style.getPropertyValue('--width')).toBe('300px');
      expect(one('app-journal-text img')!.getAttribute('alt')).toBe('Picture');
    });

    it('stands there with its title while it cannot be loaded, and tries again', async () => {
      journal.getPage.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
      await render(PHONE, openSilas);
      expect(one('h1')!.textContent).toBe('Silas');
      expect(one('app-save-problem')!.textContent).toContain('Couldn’t load this page.');

      await press('Try again');
      expect(main().textContent).toContain('Text of silas');
      expect(one('app-save-problem')).toBeNull();
    });
  });

  describe('when something is not there', () => {
    it('has a page of a kind that only a newer version knows among the others', async () => {
      const rumour = journalEntry('rumour', { title: 'The rumour', kind: 'RUMOUR' as JournalPageKind });
      index = journalIndex([silas, rumour]);
      pages['rumour'] = { ...rumour };
      await render(LAPTOP, openAt('rumour'));

      expect(main().textContent).toContain('Text of rumour');
      expect(words('app-journal-list app-journal-row')).toEqual(['People', 'Other']);
      expect(one('.thing[aria-current]')!.textContent).toContain('The rumour');
    });

    it('goes back to the start when the GM takes the open page back, and says so', async () => {
      await render(PHONE, openAt('silas'));
      await change(() => {
        index = journalIndex([inn]);
        delete pages['silas'];
      });

      expect(one('p.journal-notice')!.textContent).toBe('Your GM took this back.');
      expect(host.textContent).not.toContain('Silas');
      expect(fixture.componentInstance.way()).toEqual(JOURNAL_START);
    });

    it('says the same for a hidden page and for one that never existed', async () => {
      await render(PHONE, openAt('nothing'));

      expect(one('p.journal-notice')!.textContent).toBe('This page isn’t in your Journal.');
    });

    it('tells a GM that the page was deleted', async () => {
      await render(PHONE, host => {
        host.source.set({ role: 'gm' });
        openAt('nothing')(host);
      });

      expect(one('p.journal-notice')!.textContent).toBe('This page was deleted.');
    });

    it('shows nothing any more to somebody who left the campaign', async () => {
      await render(LAPTOP, openAt('silas'));
      live.connection.set('gone');
      await fixture.whenStable();

      expect(main().textContent!.trim()).toBe('This Journal isn’t open to you any more.');
      expect(one('nav')!.textContent!.trim()).toBe('‹\u00a0Sheet');
      expect(fixture.componentInstance.way()).toEqual(JOURNAL_START);
    });

    it('goes back to the start when the open section has nothing left', async () => {
      await render(PHONE);
      await press('Places');
      await change(() => (index = journalIndex([silas])));

      expect(one('h1')!.textContent).toBe('Journal');
      expect(words('app-journal-list app-journal-row')).toEqual(['People']);
    });

    it('says that there is no connection below what is read, in the place of the foot', async () => {
      index = { ...index, fear: { value: 4, max: 12 } };
      await render(PHONE);
      expect(one('.foot')).not.toBeNull();
      live.connection.set('failing');
      await fixture.whenStable();

      expect(main().querySelector('app-save-problem')).toBeNull();
      expect(words('app-save-problem')).toEqual(['No connection. Trying again.']);
      expect(one('.foot')).toBeNull();
      live.connection.set('live');
      await fixture.whenStable();
      expect(one('app-save-problem')).toBeNull();
      expect(one('.foot')).not.toBeNull();
    });

    it('says that there is no connection only where nothing else on the page does', async () => {
      live.connection.set('failing');
      await render(PHONE);
      expect(one('app-save-problem')!.textContent).toContain('No connection. Trying again.');

      fixture.componentInstance.source.set({ role: 'gm' });
      fixture.componentInstance.outside.set(null);
      await fixture.whenStable();
      expect(one('app-save-problem')).toBeNull();
      await press('People');
      expect(one('app-save-problem')).not.toBeNull();
    });
  });

  describe('for a GM', () => {
    const asGm = (host: Host) => {
      host.source.set({ role: 'gm' });
      host.outside.set(null);
      host.hasNotes.set(true);
    };

    it('starts on a phone with tonight and the notes, without a bar of its own', async () => {
      index = journalIndex([tonight, silas]);
      await render(PHONE, asGm);

      expect(one('header')).toBeNull();
      expect(words('app-journal-row .label')).toEqual(['Tonight', 'GM notes', 'People']);
      expect(words('app-journal-row .note')).toEqual(['Session 6', 'Not saved']);
      await press('GM notes');
      expect(main().textContent).toContain('The GM\'s own notes');
    });

    it.each([
      ['the running session', () => [tonight, silas], false, 'Session 6'],
      ['else the notes', () => [silas], true, 'The GM\'s own notes'],
      ['the notes also in an empty Journal', () => [], false, 'The GM\'s own notes'],
      ['that all is empty', () => [], true, 'The Journal is empty.'],
    ])('shows beside the list %s', async (_, pages, areNotesEmpty, shown) => {
      index = journalIndex(pages());
      await render(LAPTOP, host => {
        asGm(host);
        host.areNotesEmpty.set(areNotesEmpty);
      });

      expect(main().textContent).toContain(shown);
    });

    describe('with the browser\'s Back', () => {
      const goBack = async () => {
        const isClosed = (fixture.debugElement.query(By.directive(JournalView)).componentInstance as JournalView).closeFront();
        await fixture.whenStable();
        return isClosed;
      };

      it('has the words of a search go before the place does, where the hits are a screen of their own', async () => {
        index = journalIndex([silas]);
        await render(PHONE, asGm);
        const field = one('input[type=search]') as HTMLInputElement;
        field.value = 'inn';
        field.dispatchEvent(new Event('input'));
        await fixture.whenStable();

        expect(await goBack()).toBe(true);
        expect(field.value).toBe('');
        expect(await goBack()).toBe(false);
      });

      it('goes back in a player\'s Journal, and then to the GM\'s own', async () => {
        index = Object.assign(journalIndex([silas]), { players: [{ userId: 9, name: 'nora', characterNames: ['Bo Cask'] }] });
        await render(PHONE, asGm);
        await press('More');
        await press('Bo Cask', document);
        await press('People', one('.as-player')!);
        expect(one('.as-player h1')!.textContent).toBe('People');

        expect(await goBack()).toBe(true);
        expect(one('.as-player h1')).toBeNull();
        expect(await goBack()).toBe(true);
        expect(one('.as-player')).toBeNull();
        expect(await goBack()).toBe(false);
      });
    });

    it('shows the notes beside the list also where a search is the place', async () => {
      index = journalIndex([silas]);
      await render(LAPTOP, host => {
        asGm(host);
        host.way.set({ at: { kind: 'search' }, trail: [] });
      });

      expect(main().textContent).toContain('The GM\'s own notes');
    });

    describe('typing in the notes', () => {
      let widthNow = LAPTOP;
      let observers: ReturnType<typeof installResizeObserverStub>;
      const box = () => one('textarea')!;

      beforeEach(async () => {
        widthNow = LAPTOP;
        observers = installResizeObserverStub();
        index = journalIndex([silas]);
        await render(LAPTOP, asGm);
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => widthNow);
        box().focus();
      });

      afterEach(() => observers.restore());

      async function resize(width: number): Promise<void> {
        widthNow = width;
        observers.triggerAll();
        await fixture.whenStable();
      }

      it('goes on in the same box when a session starts and when the last word is taken out', async () => {
        const before = box();
        await change(() => (index = journalIndex([tonight])));
        await change(() => (index = journalIndex([])));
        fixture.componentInstance.areNotesEmpty.set(true);
        await fixture.whenStable();

        expect(document.activeElement).toBe(before);
      });

      it('goes on in the same box when the list has to make way, with the list one step back', async () => {
        const before = box();
        await resize(PHONE);

        expect(document.activeElement).toBe(before);
        expect(one('nav')).toBeNull();
        expect(one('.back__label')!.textContent).toBe('Journal');

        await resize(LAPTOP);
        expect(document.activeElement).toBe(before);
      });

      it('leaves the focus alone if it is elsewhere on the page', async () => {
        const search = document.createElement('input');
        document.body.append(search);
        search.focus();
        await resize(PHONE);

        expect(document.activeElement).toBe(search);
        search.remove();
      });
    });

    it.each([[500, 'Couldn’t load the Journal.'], [404, '']])('has the notes also when the Journal answers %i', async (code, says) => {
      journal.getGmIndex.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: code })));
      await render(PHONE, asGm);
      expect(words('app-journal-row .label')).toEqual(['GM notes']);
      expect(one('app-save-problem')?.textContent ?? '').toContain(says);

      await press('GM notes');
      expect(main().textContent).toContain('The GM\'s own notes');
      expect(one('app-journal-list')).toBeNull();
    });

    describe('a map', () => {
      const town = { title: 'Highwater', kind: 'MAP' as const, picture: { id: 'town', title: '', width: 1000, height: 700 } };
      beforeEach(() => {
        index = journalIndex([silas, journalEntry('town', town)]);
        pages['town'] = { ...town, pins: [], parts: [] };
      });

      async function openMap(width: number, setUp?: (host: Host) => void): Promise<void> {
        await render(width, setUp);
        await press('Maps');
        await press('Highwater', main());
      }

      it('has the room of the list too, with a way back', async () => {
        await openMap(LAPTOP);
        expect(one('.journal')!.classList).toContain('has-map');
        expect(one('app-journal-map-view')).not.toBeNull();

        await press('Back to');
        expect(one('app-journal-map-view')).toBeNull();
        expect(one('.journal')!.classList).not.toContain('has-map');
        expect(one('.is-over-map')).toBeNull();
      });

      it.each([
        ['a player', { role: 'player' }, true],
        ['a GM', { role: 'gm' }, true],
        ['a GM who sees it as somebody else', { role: 'player', as: 3 }, false],
      ] as [string, JournalSource, boolean][])('can be pointed at by %s: %#', async (_, source, canPoint) => {
        await openMap(PHONE, host => host.source.set(source));
        expect(one('app-journal-map-aim button')!.getAttribute('aria-label')).toBe(canPoint ? 'Point at the map' : 'Move the map');
      });
    });

    it('links the sheet of an NPC', async () => {
      pages['silas'] = { npc: { sheetId: 44, name: 'Silas' } } as Partial<GmJournalPage>;
      await render(LAPTOP, asGm);
      await press('People');
      await press('Silas');

      expect(one('a[href="/character/44"]')!.textContent).toBe('Open the NPC sheet');
    });
  });
});
