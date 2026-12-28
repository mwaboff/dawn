import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GmJournalIndex, GmJournalSearchHit, JournalAudience, JournalIndex, JournalSearchHit } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { FakeJournalLive, fakeJournalLive } from '../../../testing/fake-journal-live';
import { journalEntry, journalIndex, journalPage } from '../../../testing/journal-samples';
import { LAPTOP, PHONE } from '../../../testing/journal-screen';
import { ANSWER_TIMEOUT_MS } from '../../../utils/save-queue';
import { JournalLive } from '../journal-live.service';
import { JOURNAL_START, JournalWay } from '../journal-place';
import { JournalSource } from '../journal-store.service';
import { JournalView } from '../journal-view/journal-view';
import { JournalTextEditing } from '../markdown/journal-textarea/journal-text-editing';
import { JournalTextarea } from '../markdown/journal-textarea/journal-textarea';
import { JournalTextareaBar } from '../markdown/journal-textarea/journal-textarea-bar';
import { JournalSearch } from './journal-search';
import { TYPING_PAUSE_MS } from './journal-search-state';
import { GameTable } from '../table/game-table.service';

@Component({
  imports: [JournalView, JournalTextarea, JournalTextareaBar],
  providers: [JournalTextEditing],
  template: `
    <app-journal-view [campaignId]="7" [source]="source()" [outside]="outside()" [(way)]="way" />
    @if (hasEditor()) {
      <app-journal-textarea-bar />
      <app-journal-textarea label="Text" [value]="''" />
    }
  `,
})
class Host {
  readonly source = signal<JournalSource>({ role: 'player' });
  readonly outside = signal<string | null>('Sheet');
  readonly way = signal<JournalWay>(JOURNAL_START);
  readonly hasEditor = signal(false);
}

describe('Journal search', () => {
  let live: FakeJournalLive;
  const pages = [journalEntry('silas', { title: 'Silas' }), journalEntry('inn', { title: 'The inn', kind: 'PLACE' })];
  const silasHit: JournalSearchHit = { pageId: 'silas', kind: 'PERSON', title: 'Silas', snippet: 'Runs the inn' };
  const innHit: JournalSearchHit = { pageId: 'inn', partId: 'cellar', kind: 'PLACE', title: 'The inn', snippet: 'Cellar: Barrels.' };

  let index: JournalIndex | GmJournalIndex;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;

  const journal = {
    getIndex: vi.fn(() => of(index)),
    getTable: vi.fn(() => of({ lines: [] })),
    getGmIndex: vi.fn(() => of(index)),
    getPage: vi.fn((_: number, id: string) => of(journalPage(id, { title: id === 'inn' ? 'The inn' : 'Silas' }))),
    getGmPage: vi.fn((_: number, id: string) => of(journalPage(id))),
    markSeen: vi.fn(() => of(undefined)),
    search: vi.fn<(campaignId: number, query: string) => Observable<JournalSearchHit[]>>(),
    searchAsGm: vi.fn<(campaignId: number, query: string) => Observable<GmJournalSearchHit[]>>(),
    pictureUrl: (_: number, id: string) => `/pictures/${id}`,
  };

  const all = (selector: string) => Array.from(host.querySelectorAll<HTMLElement>(selector));
  const one = (selector: string) => host.querySelector<HTMLElement>(selector);
  const titles = () => all('.hit__title').map(element => element.textContent!.trim());
  const field = () => one('input[type="search"]') as HTMLInputElement | null;

  async function render(width: number, setUp: (host: Host) => void = () => undefined): Promise<void> {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    fixture = TestBed.createComponent(Host);
    setUp(fixture.componentInstance);
    host = fixture.nativeElement;
    document.body.append(host);
    await fixture.whenStable();
  }

  async function press(element: HTMLElement | null): Promise<void> {
    element!.click();
    await fixture.whenStable();
  }

  async function wait(ms = TYPING_PAUSE_MS): Promise<void> {
    await fixture.whenStable();
    vi.advanceTimersByTime(ms);
    await fixture.whenStable();
  }

  async function type(words: string): Promise<void> {
    field()!.value = words;
    field()!.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function key(name: string): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    field()!.dispatchEvent(event);
    await fixture.whenStable();
    return event;
  }

  async function check(nextRevision: string): Promise<void> {
    live.hear({ role: 'PLAYER', revision: nextRevision });
    await fixture.whenStable();
  }

  /** The lists as they are after the GM has changed something. */
  async function change(nextRevision: string, listed = pages): Promise<void> {
    index = journalIndex(listed, { revision: nextRevision });
    await check(nextRevision);
  }

  /** From now on every search waits until the test answers it. */
  function holdAnswers(): Subject<JournalSearchHit[]>[] {
    const answers: Subject<JournalSearchHit[]>[] = [];
    journal.search.mockImplementation(() => {
      answers.push(new Subject());
      return answers.at(-1)!;
    });
    return answers;
  }

  async function answer(request: Subject<JournalSearchHit[]>, hits: JournalSearchHit[]): Promise<void> {
    request.next(hits);
    request.complete();
    await fixture.whenStable();
  }

  const gmIndex = (overrides: Partial<GmJournalIndex> = {}): GmJournalIndex => ({
    campaignName: 'The Long Road',
    revision: 'r1',
    characters: [],
    pages: pages.map(page => ({ ...page, audience: { kind: 'GM' as const } })),
    isEnded: false,
    npcs: [],
    nextSessionNumber: 1,
    players: [{ userId: 4, name: 'sam', characterNames: ['Tam Reed'] }],
    ...overrides,
  });

  const gmHit = (hit: JournalSearchHit): GmJournalSearchHit => ({ ...hit, audience: { kind: 'GM' } });

  const asGm = (testHost: Host) => {
    testHost.source.set({ role: 'gm' });
    testHost.outside.set(null);
  };

  beforeEach(() => {
    // Only what the pause and the timeouts run on, so that Angular goes on by itself.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    live = fakeJournalLive();
    index = journalIndex(pages);
    journal.search.mockReset().mockReturnValue(of([silasHit, innHit]));
    journal.searchAsGm.mockReset();
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        { provide: JournalService, useValue: journal },
        GameTable,
        { provide: JournalLive, useValue: live },
      ],
    });
  });

  afterEach(() => {
    host.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows hits in place of the list from two letters on, and asks once for a word typed in one go', async () => {
    await render(LAPTOP);
    await type('i');
    await wait();
    expect(journal.search).not.toHaveBeenCalled();
    expect(one('app-journal-list')).not.toBeNull();

    await type('in');
    await type('inn');
    await wait();

    expect(journal.search.mock.calls).toEqual([[7, 'inn', undefined]]);
    expect(titles()).toEqual(['Silas', 'The inn']);
    expect(all('mark').map(mark => mark.textContent)).toEqual(['inn', 'inn']);
    expect(one('app-journal-list')).toBeNull();
  });

  it('drops a late answer to what was typed before', async () => {
    const answers: Subject<JournalSearchHit[]>[] = [];
    journal.search.mockImplementation(() => {
      answers.push(new Subject());
      return answers.at(-1)!;
    });
    await render(LAPTOP);
    await type('in');
    await wait();
    await type('inn');
    await wait();

    answers[1].next([innHit]);
    answers[0].next([silasHit]);
    await fixture.whenStable();

    expect(titles()).toEqual(['The inn']);
  });

  it('says that nothing was found, but not before the answer for those words is there', async () => {
    journal.search.mockReturnValueOnce(of([])).mockReturnValue(new Subject());
    await render(LAPTOP);
    await type('bell');
    await wait();
    expect(one('.note')!.textContent).toBe('Nothing with “bell”.');

    await type('bells');
    await wait();
    expect(one('.note')).toBeNull();
  });

  it('leads back from a hit to the hits, with the words still there', async () => {
    index = gmIndex();
    await render(PHONE, asGm);
    journal.searchAsGm.mockReturnValue(of([{ ...innHit, audience: { kind: 'ALL' } }]));
    await type('barrel');
    await wait();
    await press(one('.hit'));
    expect(one('.back__label')!.textContent).toBe('Search');
    expect(field()).toBeNull();

    await press(one('.back'));

    expect(field()!.value).toBe('barrel');
    expect(titles()).toEqual(['The inn']);
    expect(one('header')).toBeNull();
    expect(journal.searchAsGm).toHaveBeenCalledOnce();
  });

  it('keeps the words out of where the user is', async () => {
    await render(PHONE);
    await press(one('.find-button'));
    await type('barrel');
    await wait();
    await press(all('.hit')[1]);

    expect(JSON.stringify(fixture.componentInstance.way())).not.toContain('barrel');
  });

  describe('when the Journal changes under the hits', () => {
    it('keeps them where they are until the next answer is here', async () => {
      await render(LAPTOP);
      await type('inn');
      await wait();
      const answers = holdAnswers();
      const before = all('.hit');

      await change('r2');
      expect(all('.hit')).toEqual(before);
      await wait();
      expect(all('.hit')).toEqual(before);

      await answer(answers[0], [innHit]);
      expect(titles()).toEqual(['The inn']);
    });

    it('takes a hit away at once when its page is no longer in the lists', async () => {
      await render(LAPTOP);
      await type('inn');
      await wait();
      holdAnswers();

      await change('r2', [pages[1]]);

      expect(titles()).toEqual(['The inn']);
      expect(host.textContent).not.toContain('Silas');
    });

    it('keeps the hit chosen with the arrows chosen, wherever the next answer puts it', async () => {
      await render(LAPTOP);
      await type('inn');
      await wait();
      await key('ArrowDown');
      journal.search.mockReturnValue(of([innHit, silasHit]));

      await change('r2');
      await wait();

      expect(titles()).toEqual(['The inn', 'Silas']);
      expect(field()!.getAttribute('aria-activedescendant')).toBe('journal-hit-inn');
    });

    it('chooses the first hit again for other words', async () => {
      await render(LAPTOP);
      await type('in');
      await wait();
      await key('ArrowDown');

      await type('inn');
      await wait();

      expect(field()!.getAttribute('aria-activedescendant')).toBe('journal-hit-silas');
    });

    it('asks one at a time, so that a slow answer still arrives', async () => {
      const answers = holdAnswers();
      await render(LAPTOP);
      await type('inn');
      await wait();

      await change('r2');
      await wait();
      await change('r3');
      await wait();
      expect(answers.length).toBe(1);

      await answer(answers[0], [silasHit]);
      expect(titles()).toEqual(['Silas']);
      await wait();
      expect(answers.length).toBe(2);
      await answer(answers[1], [innHit]);
      await wait();
      expect(titles()).toEqual(['The inn']);
      expect(answers.length).toBe(2);
    });

    it('does not let "New page" move up when a hit goes', async () => {
      // A hit is 66px high, and a box is as high as it was told to be at least.
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        return Math.max(parseInt(this.style.minHeight, 10) || 0, this.querySelectorAll('.hit').length * 66);
      });
      index = gmIndex();
      journal.searchAsGm.mockReturnValue(of([gmHit(silasHit), gmHit(innHit)]));
      await render(PHONE, asGm);
      await type('inn');
      await wait();
      expect(one('.above')!.style.minHeight).toBe('132px');

      journal.searchAsGm.mockReturnValue(of([gmHit(innHit)]));
      index = gmIndex({ revision: 'r2' });
      await check('r2');
      await wait();
      expect(titles()).toEqual(['The inn']);
      expect(one('.above')!.style.minHeight).toBe('132px');

      await type('inne');
      await wait();
      expect(one('.above')!.style.minHeight).toBe('66px');
    });

    it('drops "Your GM took this back." once the user searches on', async () => {
      await render(PHONE);
      await press(one('.find-button'));
      await type('inn');
      await wait();
      await press(all('.hit')[0]);
      await change('r2', [pages[1]]);
      expect(one('p.journal-notice')).not.toBeNull();

      await type('in');

      expect(one('p.journal-notice')).toBeNull();
    });
  });

  it('says that it could not search, and tries again on a tap or once the server answers', async () => {
    journal.search.mockReturnValue(throwError(() => new Error('offline')));
    await render(LAPTOP);
    await type('inn');
    await wait();
    expect(one('app-save-problem')!.textContent).toContain('Couldn’t search.');
    expect(live.checkSoon).toHaveBeenCalledTimes(1);

    await press(one('app-save-problem button'));
    await wait();
    expect(journal.search).toHaveBeenCalledTimes(2);

    // Asked again on its own, it says so until there is an answer.
    const answers = holdAnswers();
    await check('r1');
    await wait();
    expect(one('app-save-problem')).not.toBeNull();
    answers[0].error(new Error('offline'));
    await fixture.whenStable();

    journal.search.mockReturnValue(of([innHit]));
    await check('r1');
    await wait();
    expect(titles()).toEqual(['The inn']);
    expect(one('app-save-problem')).toBeNull();
  });

  it('gives up on an answer that does not come', async () => {
    holdAnswers();
    await render(LAPTOP);
    await type('inn');
    await wait();

    await wait(ANSWER_TIMEOUT_MS);

    expect(one('app-save-problem')!.textContent).toContain('Couldn’t search.');
  });

  it('forgets the search when the Journal is seen as somebody else', async () => {
    index = gmIndex();
    await render(LAPTOP, asGm);
    await type('inn');

    fixture.componentInstance.source.set({ role: 'player', as: 4 });
    await fixture.whenStable();

    expect(field()!.value).toBe('');
  });

  it('tells a GM who sees each hit and offers a page with the words as its title', async () => {
    index = gmIndex();
    index.pages = index.pages.map(page => (page.id === 'inn' ? { ...page, audience: { kind: 'ALL' } } : page));
    journal.searchAsGm.mockReturnValue(of([
      { ...silasHit, audience: { kind: 'GM' } }, { ...innHit, audience: { kind: 'SOME', userIds: [4] } },
    ]));
    await render(LAPTOP, asGm);
    const newPage = vi.fn();
    fixture.debugElement.query(By.directive(JournalSearch)).componentInstance.newPage.subscribe(newPage);

    await type('  Bell House ');
    await wait();
    expect(all('app-journal-audience-mark').map(mark => mark.textContent!.trim())).toEqual(['GM only', 'Tam Reed']);

    await press(one('.new'));
    expect(one('.new')!.textContent!.trim()).toBe('New page “Bell House”');
    expect(newPage).toHaveBeenCalledWith('Bell House');
  });

  it.each<[string, JournalAudience, JournalAudience, string]>([
    ['is for everyone who has its hidden page', { kind: 'GM' }, { kind: 'ALL' }, 'GM only'],
    ['is for everyone who has its page', { kind: 'SOME', userIds: [4] }, { kind: 'ALL' }, 'Tam Reed'],
    ['is hidden on a page for everyone', { kind: 'ALL' }, { kind: 'GM' }, 'GM only'],
    ['is for one who does not have its page', { kind: 'SOME', userIds: [5] }, { kind: 'SOME', userIds: [4] }, 'GM only'],
    ['is a page for everyone', { kind: 'ALL' }, { kind: 'ALL' }, 'Everyone'],
  ])('shows who really sees what was found: it %s', async (_, page, found, words) => {
    index = gmIndex();
    index.pages = index.pages.map(entry => ({ ...entry, audience: page }));
    journal.searchAsGm.mockReturnValue(of([{ ...innHit, audience: found }]));
    await render(LAPTOP, asGm);
    await type('barrels');
    await wait();

    expect(one('app-journal-audience-mark')!.textContent!.trim()).toBe(words);
  });

  it('marks for a player what not everyone has, also for whoever only hears it', async () => {
    journal.search.mockReturnValue(of([{ ...silasHit, forYou: true }, innHit]));
    await render(LAPTOP);
    await type('inn');
    await wait();

    expect(all('.hit').map(hit => [hit.classList.contains('is-for-some'), hit.textContent!.includes('Not everyone has this')])).toEqual([[true, true], [false, false]]);
  });

  it('offers no new page in an ended campaign', async () => {
    index = gmIndex({ isEnded: true });
    journal.searchAsGm.mockReturnValue(of([]));
    await render(LAPTOP, asGm);
    await type('bell');
    await wait();

    expect(one('.new')).toBeNull();
  });

  it('gives a player no sign of who sees a hit, and no new page', async () => {
    await render(LAPTOP);
    await type('inn');
    await wait();

    expect(one('app-journal-audience-mark')).toBeNull();
    expect(one('.new')).toBeNull();
  });

  it('has no field in an empty Journal', async () => {
    index = journalIndex([]);
    await render(LAPTOP);

    expect(field()).toBeNull();
  });

  it('keeps a player\'s field on a phone behind the button, and gives it the focus at once', async () => {
    await render(PHONE);
    expect(field()).toBeNull();

    one('.find-button')!.click();
    expect(document.activeElement).toBe(field());
    await fixture.whenStable();
    expect(one('app-journal-start-view')).toBeNull();

    await type('inn');
    await wait();
    await press(one('.find-button'));
    expect(field()).toBeNull();
    expect(one('app-journal-start-view')).not.toBeNull();
    expect(titles()).toEqual([]);
  });

  describe('by keyboard', () => {
    it('leaves Ctrl+K to the text box while the focus is in it', async () => {
      await render(LAPTOP, testHost => testHost.hasEditor.set(true));
      const box = one('textarea') as HTMLTextAreaElement;
      const ctrlK = async (target: HTMLElement) => {
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
        await fixture.whenStable();
      };
      box.focus();
      await fixture.whenStable();

      await ctrlK(box);
      const findPage = one('input[aria-label="Find a page"]')!;
      expect(document.activeElement).toBe(findPage);

      await ctrlK(findPage);
      expect(one('input[aria-label="Find a page"]')).toBeNull();
      expect(document.activeElement).toBe(box);
    });

    it('comes to the field with Ctrl+K', async () => {
      await render(LAPTOP);
      const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true });

      document.dispatchEvent(event);

      expect(document.activeElement).toBe(field());
      expect(event.defaultPrevented).toBe(true);
    });

    it('opens the hit chosen with the arrows on Enter', async () => {
      await render(LAPTOP);
      await type('inn');
      await wait();

      await key('ArrowDown');
      await key('ArrowDown');
      expect(field()!.getAttribute('aria-activedescendant')).toBe('journal-hit-inn');
      await key('Enter');

      expect(fixture.componentInstance.way().at).toMatchObject({ kind: 'page', pageId: 'inn', partId: 'cellar' });
    });

    it('opens nothing on Enter while the answer is not there', async () => {
      await render(LAPTOP);
      await type('inn');
      await wait();
      await type('inne');

      await key('Enter');

      expect(fixture.componentInstance.way().at.kind).toBe('start');
    });

    it('empties the field on Escape, and leaves the key alone once it is empty', async () => {
      await render(LAPTOP);
      await type('inn');

      expect((await key('Escape')).defaultPrevented).toBe(true);
      expect(field()!.value).toBe('');
      expect((await key('Escape')).defaultPrevented).toBe(false);
    });
  });

  it('empties the field with its button and stays in it', async () => {
    await render(LAPTOP);
    await type('inn');

    await press(one('.find__clear'));

    expect(field()!.value).toBe('');
    expect(document.activeElement).toBe(field());
  });
});
