import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, delay, firstValueFrom, map, switchMap, throwError, timer } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { GmJournalPage, JournalAudience, JournalAudienceChange, JournalIndex } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { FakeJournalLive, fakeJournalLive } from '../../testing/fake-journal-live';
import { atSpecTime, clickAgain, clickOnce, clickTwice } from '../../testing/clicks';
import { FakeJournalServer } from '../../testing/fake-journal-server';
import { ALL, GM, gmJournalPage, some } from '../../testing/journal-samples';
import { LAPTOP, PHONE, button, hasButton, nameOf } from '../../testing/journal-screen';
import { audienceIn, statesOn, withAudiences } from './audience/describe-sharing';
import { JournalLive } from './journal-live.service';
import { JOURNAL_START, JournalWay } from './journal-place';
import { ChosenAudience, withoutHidden } from './journal-sharing';
import { JournalCovers, JournalView } from './journal-view/journal-view';
import { FearSharing } from './table/fear-sharing';
import { GameTable } from './table/game-table.service';
import { TableStrip } from './table/table-strip/table-strip';

@Component({
  imports: [JournalView],
  template: `<app-journal-view [campaignId]="7" [source]="{ role: 'gm' }" [outside]="outside()" [(way)]="way" (covers)="covers = $event" />`,
})
class Host {
  readonly outside = signal<string | null>(null);
  readonly way = signal<JournalWay>(JOURNAL_START);
  covers?: JournalCovers;
}

describe('withoutHidden', () => {
  type Audiences = Readonly<Record<string, JournalAudience>>;
  const players = [7, 8, 9].map(userId => ({ userId, name: `player ${userId}`, characterNames: [] }));
  const pageWith = ({ inn, ...parts }: Audiences) => (
    gmJournalPage('inn', { audience: inn, parts: Object.entries(parts).map(([id, audience]) => ({ id, text: id, audience })) }));
  const audiencesOn = (page: GmJournalPage) => Object.fromEntries(statesOn(page).map(({ id, audience }) => [id, audience]));

  /** @param steps the audiences before the save, after it, and after each change that opened the page */
  function undoAll(...steps: Audiences[]): { changes: number; left: Audiences } {
    const pages = steps.reduce<GmJournalPage[]>((all, step) => [...all, pageWith({ ...audiencesOn(all.at(-1) ?? pageWith(step)), ...step })], []);
    const changes = pages.slice(1).map((page, i): JournalAudienceChange => {
      const changed = Object.keys(steps[i + 1]);
      const statesIn = (of: GmJournalPage) => statesOn(of).filter(({ id }) => changed.includes(id));
      return { now: statesIn(page), before: statesIn(pages[i]), state: '', readers: '' };
    });
    const chosen = Object.entries(steps[1]).map(([id, audience]): ChosenAudience => ({ id, audience, givenTo: [] }));
    const undone = withoutHidden(changes, chosen, pages[0], pages.at(-1)!, players);
    const left = [...undone].reverse().reduce((page, { now, before }) => {
      // The server undoes only what is still as the change left it.
      expect(now.map(({ id, audience }) => audienceIn(statesOn(page), id, audience))).toEqual(now.map(({ audience }) => audience));
      return withAudiences(page, before);
    }, pages.at(-1)!);
    return { changes: undone.length, left: audiencesOn(left) };
  }

  it.each<[string, Audiences[], Audiences]>([
    ['what was only given', [{ inn: ALL, a: GM }, { a: some(7) }], { inn: ALL, a: GM }],
    ['only the giving of what went from one player to another', [{ inn: ALL, a: some(7) }, { a: some(8) }], { inn: ALL, a: GM }],
    ['it from none who had it all the time', [{ inn: ALL, a: some(7, 8) }, { a: some(8, 9) }], { inn: ALL, a: some(8) }],
    ['the page as well, but not what was set to "GM only" while nobody had that', [{ inn: GM, a: ALL, b: ALL }, { a: GM, b: some(7) }, { inn: some(7) }], { inn: GM, a: GM, b: ALL }],
    ['a part from the player who got it with the page, instead of the one who had both', [{ inn: some(7), a: ALL }, { a: some(8) }, { inn: some(7, 8) }], { inn: some(7), a: GM }],
    ['a page that was opened in two steps', [{ inn: some(8), a: ALL }, { a: some(7, 9) }, { inn: some(8, 9), a: some(9) }, { a: some(7, 9) }], { inn: some(8), a: GM }],
    ['the right things of all in one save', [
      { inn: some(7), given: GM, hidden: ALL, moved: some(7), unseen: some(9) },
      { given: some(8), hidden: GM, moved: some(8), unseen: GM },
      { inn: some(7, 8) },
    ], { inn: some(7), given: GM, hidden: GM, moved: GM, unseen: GM }],
  ])('takes back %s', (_, steps, left) => {
    expect(undoAll(...steps).left).toEqual(left);
  });

  it('leaves nothing to undo of what was only hidden', () => {
    expect(undoAll({ inn: ALL, a: some(7), b: ALL }, { a: GM, b: some(7, 8) })).toEqual({ changes: 0, left: { inn: ALL, a: GM, b: some(7, 8) } });
  });
});

describe('Who sees what in the Journal', () => {
  let live: FakeJournalLive;
  let server: FakeJournalServer;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;
  let view: Host;
  /** What the clock says that rows are compared with. Long ago, unless a test is about that. */
  let now: number;

  const buttons = () => Array.from(document.querySelectorAll('button'));
  const signOf = (thing: string) => nameOf(button(`Who sees ${thing}: `)).slice(`Who sees ${thing}: `.length);
  const pageSign = () => signOf('“The inn”');
  const listSign = () => host.querySelector('.thing[aria-current] app-journal-audience-mark')!.textContent!.trim();
  const inPopover = () => document.querySelector<HTMLElement>('.popover');
  const box = (player: string) => Array.from(document.querySelectorAll('[role=checkbox]')).find(row => row.textContent!.includes(player))!;
  const isTicked = (player: string) => box(player).getAttribute('aria-checked') === 'true';
  const message = () => Array.from(document.querySelectorAll('.message p'), element => element.textContent).join('|');
  const stored = () => server.pages.get('inn')!;
  const audienceOf = (id: string) => stored().parts.find(part => part.id === id)!.audience;

  const settle = async () => (vi.isFakeTimers() ? void await vi.advanceTimersByTimeAsync(20) : void await fixture.whenStable());
  async function tap(element: Element): Promise<void> {
    clickOnce(element);
    await settle();
  }
  const press = (text: string, within?: ParentNode) => tap(button(text, within));
  async function ask(thing: string): Promise<void> {
    await press(`Who sees ${thing}`);
  }

  async function render(page: Partial<GmJournalPage> = {}, width = PHONE): Promise<void> {
    server.pages.set('inn', gmJournalPage('inn', {
      title: 'The inn', kind: 'PLACE',
      parts: [{ id: 'cellar', heading: 'In the cellar', text: 'Barrels', audience: ALL }, { id: 'roof', heading: 'On the roof', text: 'Tiles', audience: ALL }],
      ...page,
    }));
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    TestBed.inject(FearSharing).start(7);
    fixture = TestBed.createComponent(Host);
    view = fixture.componentInstance;
    view.way.set({ at: { kind: 'page', pageId: 'inn' }, trail: [] });
    host = fixture.nativeElement;
    document.body.append(host);
    await settle();
  }

  async function changeElsewhere(change: () => void): Promise<void> {
    change();
    live.hear();
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    now = -1e9;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    live = fakeJournalLive();
    server = new FakeJournalServer();
    server.players = [
      { userId: 7, name: 'sam', characterNames: ['Tam Reed'] },
      { userId: 8, name: 'ada', characterNames: ['Nim Ashe'] },
      { userId: 9, name: 'kim', characterNames: [] },
    ];
    server.pages.set('silas', gmJournalPage('silas', { title: 'Silas' }));
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user: signal({ id: 3 }) } },
        { provide: JournalService, useValue: server },
        GameTable, FearSharing,
        { provide: JournalLive, useValue: live },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    fixture.destroy();
    host.remove();
    vi.restoreAllMocks();
  });

  describe('on the table', () => {
    const onTable = () => server.table?.pageId ?? null;
    const isAsking = () => hasButton('Share with everyone and show');

    it('shows a page that everyone has at once, and stops in the same place', async () => {
      await render({ audience: ALL });
      const show = button('Show “The inn”');
      await tap(show);

      expect(onTable()).toBe('inn');
      expect(server.showOnTable).toHaveBeenCalledWith(7, { pageId: 'inn' });
      expect(nameOf(show)).toBe('Stop showing “The inn”');
      expect(message()).toBe('“The inn” is on the table. Everyone sees it now.');
      expect(hasButton('Undo')).toBe(false);
      await tap(show);
      expect(onTable()).toBeNull();
      expect(stored().audience).toEqual(ALL);
      expect(message()).toBe('“The inn” is off the table. Everyone still has it.');
    });

    it('does not stop with the second of two taps, however quick the answer was', async () => {
      await render({ audience: ALL });
      const show = button('Show “The inn”');
      const event = new MouseEvent('click', { bubbles: true, detail: 1 });
      now = event.timeStamp - 200;
      await tap(show);
      show.dispatchEvent(event);
      await settle();

      expect(onTable()).toBe('inn');
      expect(server.clearTable).not.toHaveBeenCalled();
    });

    it('asks before it shares, and says what does not open with the page', async () => {
      await render({ audience: some(7), parts: [{ id: 'a', heading: 'Open', text: '', audience: ALL }, { id: 'b', heading: 'Secret', text: '', audience: GM }] });
      await press('Show “The inn”');

      expect(inPopover()!.textContent).toContain('Show “The inn”?');
      expect(inPopover()!.textContent).toContain('Stays GM only: “Secret”.');
      expect(onTable()).toBeNull();
      expect(stored().audience).toEqual(some(7));
    });

    it('shares and shows in one, and takes back both', async () => {
      await render({ audience: some(7) });
      await press('Show “The inn”');
      await press('Share with everyone and show');

      expect(onTable()).toBe('inn');
      expect(isAsking()).toBe(false);
      expect(pageSign()).toBe('Everyone');
      expect(message()).toBe('Everyone can see “The inn” now.');
      await press('Undo');
      expect(stored().audience).toEqual(some(7));
      expect(onTable()).toBeNull();
      expect(hasButton('Show “The inn”')).toBe(true);
    });

    it('does not share with a tap right after the one that opened the window', async () => {
      await render();
      await press('Show “The inn”');
      clickAgain(button('Share with everyone and show'), 'finger');
      await settle();

      expect(server.showOnTable).not.toHaveBeenCalled();
      expect(isAsking()).toBe(true);
    });

    it('does not share right after a line above the button has come or gone', async () => {
      await render({ parts: [{ id: 'a', heading: 'Secret', text: '', audience: GM }] });
      await press('Show “The inn”');
      const event = new MouseEvent('click', { bubbles: true, detail: 1 });
      now = event.timeStamp - 200;
      await changeElsewhere(() => server.changeElsewhere('inn', { parts: [{ id: 'a', heading: 'Secret', text: '', audience: ALL }] }));
      expect(inPopover()!.textContent).not.toContain('Stays GM only');
      button('Share with everyone and show').dispatchEvent(event);
      await settle();

      expect(server.showOnTable).not.toHaveBeenCalled();
    });

    it('does not show with a tap right after one on something else', async () => {
      await render({ audience: ALL });
      clickOnce(document.body);
      clickAgain(button('Show “The inn”'), 'finger');
      await settle();

      expect(server.showOnTable).not.toHaveBeenCalled();
    });

    it('does not stop with the second half of a slow double click', async () => {
      await render({ audience: ALL });
      const show = button('Show “The inn”');
      await tap(show);
      clickAgain(show);
      await settle();

      expect(onTable()).toBe('inn');
    });

    it.each<[string, Partial<GmJournalPage>]>([
      ['a part opens with it by now', { parts: [{ id: 'a', heading: 'Secret', text: '', audience: ALL }] }],
      ['its title is another one by now', { title: 'The spy’s inn' }],
      ['others have it by now', { audience: some(7) }],
    ])('asks again if %s, with what is true', async (_, changed) => {
      await render({ audience: some(8), parts: [{ id: 'a', heading: 'Secret', text: '', audience: GM }] });
      await press('Show “The inn”');
      server.pages.set('inn', { ...stored(), ...changed });
      await press('Share with everyone and show');

      expect(onTable()).toBeNull();
      expect(stored().audience).not.toEqual(ALL);
      expect(inPopover()!.textContent).toContain('This page has changed in the meantime.');
      expect(inPopover()!.textContent!.includes('Stays GM only: “Secret”.')).toBe(!changed.parts);
      await press('Share with everyone and show');
      expect(onTable()).toBe('inn');
    });

    it('takes no tap for a second after it has asked again, and no key that is held down', async () => {
      await render();
      await press('Show “The inn”');
      server.next.push(new HttpErrorResponse({ status: 409, error: { error: 'Edit Conflict' } }));
      const event = new MouseEvent('click', { bubbles: true, detail: 1 });
      clickOnce(button('Share with everyone and show'));
      now = event.timeStamp - 900;
      await settle();
      expect(isAsking()).toBe(true);

      const share = button('Share with everyone and show');
      share.dispatchEvent(event);
      const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
      share.dispatchEvent(held);
      await settle();
      expect(held.defaultPrevented).toBe(true);
      expect(server.showOnTable).toHaveBeenCalledTimes(1);
    });

    it('asks nothing again when everyone has the page by now', async () => {
      await render();
      await press('Show “The inn”');
      server.pages.set('inn', { ...stored(), audience: ALL });
      server.next.push(new HttpErrorResponse({ status: 409, error: { error: 'Edit Conflict' } }));
      await press('Share with everyone and show');

      expect(isAsking()).toBe(false);
      expect(message()).toBe('Not shared: this has changed in the meantime. Check it, then share again.');
    });

    it('leaves the "Undo" of what was shared when it is stopped', async () => {
      await render();
      await press('Show “The inn”');
      await press('Share with everyone and show');
      await press('Stop showing');

      expect(message()).toBe('Everyone can see “The inn” now.');
      expect(hasButton('Undo')).toBe(true);
    });

    it('is empty once the page is hidden', async () => {
      await render({ audience: ALL });
      await press('Show “The inn”');
      await ask('“The inn”');
      await press('GM only');

      expect(onTable()).toBeNull();
      expect(hasButton('Stop showing')).toBe(false);
    });

    it('shares only what the GM saw, also if the request has to wait', async () => {
      vi.useFakeTimers();
      await render();
      TestBed.inject(GameTable).saves.add(timer(1000)).subscribe();
      await press('Show “The inn”');
      await press('Share with everyone and show');
      await changeElsewhere(() => server.pages.set('inn', { ...stored(), title: 'The spy’s inn' }));
      await vi.advanceTimersByTimeAsync(1000);

      expect(server.showOnTable).toHaveBeenCalledOnce();
      expect([onTable(), stored().audience]).toEqual([null, GM]);
    });

    it('waits for a tick that is on its way', async () => {
      vi.useFakeTimers();
      await render({ audience: ALL });
      await ask('“In the cellar”');
      server.next.push('slow');
      clickOnce(box('Tam Reed'));
      await press('Show “The inn”');
      expect(server.showOnTable).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1100);
      await press('Show “The inn”');
      expect(onTable()).toBe('inn');
    });

    it('says that a page is saving and not that it is shared, until the server has answered', async () => {
      vi.useFakeTimers();
      await render();
      await press('Show “The inn”');
      server.next.push('slow');
      await press('Share with everyone and show');

      expect(pageSign()).toBe('Saving');
      expect(message()).toBe('');
      expect(button('Show “The inn”').getAttribute('aria-disabled')).toBe('true');
      await vi.advanceTimersByTimeAsync(1100);
      expect(pageSign()).toBe('Everyone');
      expect(hasButton('Stop showing')).toBe(true);
    });

    it('says that it could not show a page, and offers it again', async () => {
      await render();
      await press('Show “The inn”');
      server.next.push(400);
      await press('Share with everyone and show');

      expect(message()).toBe('Couldn’t show “The inn”. Nothing has changed.');
      expect(pageSign()).toBe('GM only');
      expect(hasButton('Show “The inn”')).toBe(true);
    });

    it('finds out what became of it when the answer was lost', async () => {
      await render();
      await press('Show “The inn”');
      server.next.push('lost');
      await press('Share with everyone and show');

      expect(pageSign()).toBe('Everyone');
      expect(message()).toBe('Everyone can see “The inn” now.');
      expect(hasButton('Stop showing')).toBe(true);
    });

    it('shows nothing that was hidden on another device meanwhile', async () => {
      await render({ audience: ALL });
      server.pages.set('inn', { ...stored(), audience: GM });
      await press('Show “The inn”');

      expect(onTable()).toBeNull();
      expect(stored().audience).toEqual(GM);
      expect(pageSign()).toBe('GM only');
      expect(message()).toBe('Couldn’t show “The inn”.');
    });

    it('says that it could not stop', async () => {
      await render({ audience: ALL });
      await press('Show “The inn”');
      server.next.push(400);
      await press('Stop showing');

      expect(message()).toBe('Couldn’t take “The inn” off the table.');
      expect(hasButton('Stop showing')).toBe(true);
    });

    it('says beside the tabs that everyone still has the page, until the GM hides it', async () => {
      // Before the Journal: only what was made last stays in the document.
      const strip = TestBed.createComponent(TableStrip);
      strip.componentRef.setInput('campaignId', 7);
      strip.componentRef.setInput('isLine', true);
      strip.componentInstance.stopped.subscribe(() => TestBed.inject(GameTable).stop(7));
      const element: HTMLElement = strip.nativeElement;
      await render({ audience: ALL });
      await press('Show “The inn”');
      await tap(element.querySelector('.stop')!);
      expect(element.textContent).toContain('Everyone still has it.');

      await ask('“The inn”');
      await press('GM only');
      expect(stored().audience).toEqual(GM);
      expect(element.textContent).not.toContain('Everyone still has it.');
    });

    it('believes the server if only the answer to "Stop" was lost', async () => {
      await render({ audience: ALL });
      await press('Show “The inn”');
      server.next.push('lost');
      await press('Stop showing');

      expect(message()).toBe('“The inn” is off the table. Everyone still has it.');
      expect(hasButton('Show “The inn”')).toBe(true);
    });

    it('says that it is not known whether "Stop" worked', async () => {
      await render({ audience: ALL });
      await press('Show “The inn”');
      server.next.push('lost', 0);
      await press('Stop showing');

      expect(message()).toBe('No answer. It isn’t known whether “The inn” is still on the table.');
    });

    it('doubts only the table, not who sees it, when a page that everyone has could not be shown', async () => {
      await render({ audience: ALL });
      server.next.push(0, 0);
      await press('Show “The inn”');
      expect(pageSign()).toBe('Everyone');
      expect(message()).toBe('No answer. It isn’t known whether “The inn” is on the table.');

      server.next.push(0);
      await press('Show “The inn”');
      expect(pageSign()).toBe('Everyone');
      expect(message()).toBe('Couldn’t show “The inn”.');
      server.next.push('lost');
      await press('Show “The inn”');
      expect(message()).toBe('“The inn” is on the table. Everyone sees it now.');
      expect(hasButton('Stop showing')).toBe(true);
    });

    it('no longer says that a page is there once it was taken off beside the tabs', async () => {
      await render({ audience: ALL });
      await press('Show “The inn”');
      TestBed.inject(GameTable).stop(7);
      await settle();

      expect(message()).toBe('');
    });

    it('no longer says that everyone sees a page as soon as "Stop" beside the tabs is on its way', async () => {
      await render({ audience: ALL });
      await press('Show “The inn”');
      server.next.push('silent');
      TestBed.inject(GameTable).stop(7);
      await settle();

      expect(message()).toBe('');
    });

    it('says nothing about a page that the GM has left before the answer came', async () => {
      vi.useFakeTimers();
      await render({ audience: ALL });
      server.next.push('slow');
      await press('Show “The inn”');
      view.way.set({ at: { kind: 'page', pageId: 'silas' }, trail: [] });
      await vi.advanceTimersByTimeAsync(1100);

      expect(onTable()).toBe('inn');
      expect(message()).toBe('');
    });

    it('is not offered in an ended campaign', async () => {
      server.isEnded = true;
      await render({ audience: ALL });

      expect(hasButton('Show')).toBe(false);
    });
  });

  describe('the Fear', () => {
    const fear = () => document.querySelector<HTMLElement>('[role=switch]')!;
    const note = () => document.querySelector('#players-see-fear-note')!.textContent;

    async function openMenu(): Promise<void> {
      await render({}, LAPTOP);
      await press('More');
    }

    it('is for the GM alone until they switch it on', async () => {
      await openMenu();
      expect(fear().getAttribute('aria-checked')).toBe('false');
      await tap(fear());
      expect(server.fear.shared).toBe(true);
      expect(fear().getAttribute('aria-checked')).toBe('true');

      await tap(fear());
      expect(server.fear.shared).toBe(false);
      expect(fear().getAttribute('aria-checked')).toBe('false');
    });

    it('is not switched by a tap right after the one that opened the window, or by a second click', async () => {
      await openMenu();
      clickAgain(fear(), 'finger');
      await settle();
      expect(server.shareFear).not.toHaveBeenCalled();

      await tap(fear());
      clickAgain(fear());
      await settle();
      expect(server.fear.shared).toBe(true);
    });

    it('says that nothing has changed if that failed', async () => {
      await openMenu();
      server.next.push(400);
      await tap(fear());

      expect(fear().getAttribute('aria-checked')).toBe('false');
      expect(note()).toBe('Couldn’t save this. Nothing has changed.');
      await press('Close');
      await press('More');
      expect(note()).toBe('');
    });

    it('asks the server when the answer was lost', async () => {
      await openMenu();
      server.next.push('lost');
      await tap(fear());

      expect(fear().getAttribute('aria-checked')).toBe('true');
      expect(note()).toBe('');
    });

    it('is not said to be hidden while that is not known', async () => {
      await openMenu();
      server.next.push('lost');
      server.getGmIndex.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      await tap(fear());

      expect(note()).toBe('No answer. It isn’t known whether they see it.');
      expect(fear().getAttribute('aria-disabled')).toBe('true');
    });

    it('can not be switched in an ended campaign', async () => {
      server.isEnded = true;
      await openMenu();

      expect(fear()).toBeNull();
    });
  });

  describe('the signs', () => {
    it('names the players in the tip of the sign as well', async () => {
      await render({ audience: some(7) });

      expect(button('Who sees “The inn”').querySelector('app-journal-audience-mark')!.getAttribute('title')).toBe('Tam Reed');
    });

    it('say it for the page, and for a part in words where it differs', async () => {
      await render({
        audience: ALL,
        parts: [
          { id: 'a', heading: 'Open', text: '', audience: ALL }, { id: 'b', heading: 'Secret', text: '', audience: GM },
          { id: 'c', heading: 'Hers', text: '', audience: some(8) }, { id: 'd', text: 'No heading', audience: ALL }, { id: 'e', text: 'No heading', audience: GM },
        ],
      });

      expect(pageSign()).toBe('Everyone');
      expect([signOf('“Open”'), signOf('“Secret”'), signOf('“Hers”')]).toEqual(['Everyone', 'GM only', 'Nim Ashe']);
      expect(Array.from(host.querySelectorAll('.part .who__words'), element => element.textContent)).toEqual(['GM only', 'Nim Ashe', 'GM only']);
      expect(host.querySelectorAll('.part--hidden')).toHaveLength(2);
      expect(host.querySelectorAll('.part--for-some')).toHaveLength(1);
      expect(host.querySelectorAll('.part')[3].querySelector('button')).toBeNull();
    });

    it('stand in the lists too', async () => {
      await render({ audience: some(7) }, LAPTOP);

      expect(host.querySelector('.thing[aria-current] app-journal-audience-mark')!.textContent!.trim()).toBe('Tam Reed');
      await press('Places');
      expect(host.querySelector('app-journal-section-view app-journal-audience-mark')!.textContent!.trim()).toBe('Tam Reed');
      // Not twice beside each other.
      expect(host.querySelector('app-journal-list .thing')!.textContent!.trim()).toBe('The inn');
    });

    it('are no buttons where nothing can be changed', async () => {
      server.isEnded = true;
      await render({ audience: ALL, parts: [{ id: 'b', heading: 'Secret', text: '', audience: GM }] });

      expect(hasButton('Who sees')).toBe(false);
      expect(Array.from(host.querySelectorAll('.who__words'), element => element.textContent)).toEqual(['Everyone', 'GM only']);
    });
  });

  describe('giving', () => {
    it('gives the page to everyone with two taps, closes the window and says so', async () => {
      await render();
      await ask('“The inn”');
      await press('Everyone');

      expect(stored().audience).toEqual(ALL);
      expect(inPopover()).toBeNull();
      expect(pageSign()).toBe('Everyone');
      expect(message()).toBe('Everyone can see “The inn” now.');
    });

    it('gives a part to one player after the other, with the page and nothing else on it', async () => {
      await render();
      await ask('“In the cellar”');
      await tap(box('Tam Reed'));
      expect(message()).toBe('Tam Reed can see “In the cellar” now, and the name of its page.');
      await tap(box('kim'));

      expect(message()).toBe('kim can see “In the cellar” now, and the name of its page.');
      expect(inPopover()).not.toBeNull();
      expect([isTicked('Tam Reed'), isTicked('Nim Ashe'), isTicked('kim')]).toEqual([true, false, true]);
      expect(stored().audience).toEqual(some(7, 9));
      expect([pageSign(), signOf('“In the cellar”'), signOf('“On the roof”')]).toEqual(['Tam Reed, kim', 'Tam Reed, kim', 'GM only']);
    });

    it('shows nothing as given or hidden before the server has answered', async () => {
      vi.useFakeTimers();
      await render({ audience: ALL });
      await ask('“In the cellar”');
      server.next.push('slow');
      clickOnce(box('Tam Reed'));
      fixture.detectChanges();

      expect(isTicked('Tam Reed')).toBe(true);
      expect(box('Tam Reed').getAttribute('aria-busy')).toBe('true');
      expect(signOf('“In the cellar”')).toBe('Saving');
      expect(message()).toBe('');
      await vi.advanceTimersByTimeAsync(1100);
      expect(isTicked('Tam Reed')).toBe(false);
      expect(signOf('“In the cellar”')).toBe('Nim Ashe, kim');
      expect(message()).toBe('“In the cellar” is hidden from Tam Reed.');
    });

    it('sends the last of several quick ticks with all that came before', async () => {
      vi.useFakeTimers();
      await render({ audience: ALL, parts: [{ id: 'cellar', heading: 'In the cellar', text: '', audience: GM }] });
      await ask('“In the cellar”');
      server.next.push('slow');
      ['Tam Reed', 'Nim Ashe', 'kim'].forEach(player => {
        clickOnce(box(player));
        fixture.detectChanges();
      });
      await vi.advanceTimersByTimeAsync(1100);

      expect(audienceOf('cellar')).toEqual(some(7, 8, 9));
      expect(button('Everyone', inPopover()!).textContent).toContain('Also players who join later');
      expect(button('Everyone', inPopover()!).getAttribute('aria-pressed')).toBe('false');
    });

    it('tells a part that is always hidden from one that follows its hidden page', async () => {
      await render();
      await ask('“In the cellar”');
      expect(button('Same as the page', inPopover()!).getAttribute('aria-pressed')).toBe('true');
      await press('Always GM only');

      expect(audienceOf('cellar')).toEqual(GM);
      expect(signOf('“In the cellar”')).toBe('Always GM only');
      await ask('“In the cellar”');
      await press('Same as the page', inPopover()!);
      expect(signOf('“In the cellar”')).toBe('Same as the page');
      expect(audienceOf('cellar')).toEqual(ALL);
      expect(stored().audience).toEqual(GM);
    });

    it('says whom a part waits for that names somebody without the page', async () => {
      await render({ parts: [{ id: 'cellar', heading: 'In the cellar', text: '', audience: some(7) }] });
      await ask('“In the cellar”');

      expect([isTicked('Tam Reed'), button('Same as the page').getAttribute('aria-pressed'), button('Always GM only').getAttribute('aria-pressed')]).toEqual([false, 'false', 'false']);
      expect(inPopover()!.textContent).toContain('Tam Reed will see it once they have the page.');
    });

    it('says what stays hidden on the page, and what its links give away', async () => {
      await render({
        audience: ALL,
        parts: [{ id: 'a', heading: 'Meaning', text: '', audience: GM }, { id: 'b', text: 'The key is in the well.', audience: GM }, { id: 'c', text: 'Ask [the old man](page:silas).', audience: ALL }],
      });
      await ask('“The inn”');

      expect(inPopover()!.textContent).toContain('Stays GM only: “Meaning”, “The key is in the well”.');
      expect(inPopover()!.textContent).not.toContain('Goes with');
      expect(inPopover()!.textContent).toContain('Everyone can read “the old man” in it, but can’t open that page.');
    });

    it('names what goes with a hidden page before anybody gets it', async () => {
      await render({ parts: [{ id: 'a', text: 'Hums while he rows.', audience: ALL }, { id: 'b', text: 'He is the captain’s brother.', audience: ALL }, { id: 'c', heading: 'Debts', text: '', audience: GM }] });
      await ask('“The inn”');

      expect(inPopover()!.textContent).toContain('Goes with the page: “Hums while he rows”, “He is the captain’s brother”.');
      expect(inPopover()!.textContent).toContain('Stays GM only: “Debts”.');
      // A tap on a choice counts at once, so they come first.
      expect(inPopover()!.querySelector('.on-page')!.compareDocumentPosition(button('Everyone', inPopover()!))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      await press('Close');
      await press('Show');
      expect(inPopover()!.textContent).toContain('Goes with the page: “Hums while he rows”, “He is the captain’s brother”.');
    });

    it('says nothing of what goes with the page while that is not known, and moves no row', async () => {
      await render();
      await ask('“The inn”');
      const said = () => getComputedStyle(inPopover()!.querySelector('.on-page')!).visibility;
      expect(said()).toBe('visible');
      server.next.push('lost');
      server.getGmPage.mockImplementation(() => throwError(() => new HttpErrorResponse({ status: 0 })));
      await tap(box('Tam Reed'));

      expect(said()).toBe('hidden');
    });

    it('names the parts that stay with somebody', async () => {
      await render({ parts: [{ id: 'a', heading: 'Hers', text: '', audience: some(8) }, { id: 'b', heading: 'Secret', text: '', audience: GM }, { id: 'c', heading: 'Also hers', text: '', audience: some(8) }] });
      await ask('“The inn”');

      expect(inPopover()!.textContent).toContain('Stays with Nim Ashe: “Hers”, “Also hers”.');
      expect(inPopover()!.textContent).toContain('Stays GM only: “Secret”.');
    });

    it('opens the page along with a part for everyone, and nothing else on it', async () => {
      await render();
      await ask('“In the cellar”');
      await press('Everyone');

      expect([stored().audience, audienceOf('cellar'), audienceOf('roof')]).toEqual([ALL, ALL, GM]);
      expect(message()).toBe('Everyone can see “In the cellar” now, and the name of its page.');
    });

    it('shows the answer at once, before the lists and the page are loaded again', async () => {
      await render({}, LAPTOP);
      server.getGmPage.mockReturnValue(NEVER);
      server.getGmIndex.mockReturnValue(NEVER);
      await ask('“The inn”');
      await press('Everyone');

      expect(pageSign()).toBe('Everyone');
      expect(listSign()).toBe('Everyone');
    });

    it('takes one step after the other without the page being loaded in between', async () => {
      await render({}, LAPTOP);
      server.getGmPage.mockReturnValue(NEVER);
      const isGiven = async (thing: string, how: string) => {
        await ask(thing);
        await press(how, inPopover()!);
        expect(message()).toMatch(/can see/);
      };
      await isGiven('“In the cellar”', 'Everyone');
      await press('Undo');
      await isGiven('“The inn”', 'Everyone');
      for (const option of ['GM only', 'Everyone', 'GM only']) {
        await ask('“On the roof”');
        await press(option, inPopover()!);
      }
      await ask('“On the roof”');
      for (const name of ['Tam Reed', 'Nim Ashe', 'Tam Reed', 'kim', 'Tam Reed']) await tap(box(name));
      await press('Close');
      await ask('“The inn”');
      await press('GM only', inPopover()!);
      await press('Show “The inn”');
      await press('Share with everyone and show');

      expect(server.table?.pageId).toBe('inn');
      expect([stored().audience, audienceOf('roof'), audienceOf('cellar')]).toEqual([ALL, some(8, 9, 7), ALL]);
    });

    it('does not take a text for seen that was changed before it was hidden here', async () => {
      await render({ audience: ALL }, LAPTOP);
      server.pages.set('inn', { ...stored(), parts: stored().parts.map(part => ({ ...part, text: 'It was the duke.' })) });
      const getGmPage = server.getGmPage.getMockImplementation()!;
      server.getGmPage.mockReturnValue(NEVER);
      await ask('“In the cellar”');
      await press('GM only', inPopover()!);
      await ask('“In the cellar”');
      server.getGmPage.mockImplementation(getGmPage);
      await press('Everyone', inPopover()!);

      expect(audienceOf('cellar')).toEqual(GM);
      expect(message()).toBe('Not shared: this has changed in the meantime. Check it, then share again.');
      expect(host.textContent).toContain('It was the duke.');
      await ask('“In the cellar”');
      await press('Everyone', inPopover()!);
      expect(audienceOf('cellar')).toEqual(ALL);
    });

    it('works before anybody has joined', async () => {
      server.players = [];
      await render();
      await ask('“The inn”');
      expect(inPopover()!.textContent).toContain('Nobody has joined this campaign yet.');
      expect(button('Everyone').textContent).toContain('Also players who join later');
      await press('Everyone');

      expect(message()).toBe('Everyone can see “The inn” now.');
    });
  });

  describe('while an answer is on its way', () => {
    beforeEach(() => vi.useFakeTimers());
    const wait = async (ms = 1100) => {
      await vi.advanceTimersByTimeAsync(ms);
    };

    it('takes no box after another choice, which would work with old ticks', async () => {
      await render({ parts: [{ id: 'cellar', heading: 'In the cellar', text: '', audience: GM }] });
      await ask('“In the cellar”');
      server.next.push('slow');
      await press('Same as the page');
      await ask('“In the cellar”');
      expect(box('Nim Ashe').getAttribute('aria-disabled')).toBe('true');
      await tap(box('Nim Ashe'));
      await wait();

      expect(server.setAudience).toHaveBeenCalledOnce();
      expect([stored().audience, audienceOf('cellar')]).toEqual([GM, ALL]);
      await tap(box('Nim Ashe'));
      expect([stored().audience, audienceOf('cellar')]).toEqual([some(8), some(8)]);
    });

    it('changes nothing on a page that is being hidden', async () => {
      await render({ audience: some(7, 8) });
      await ask('“The inn”');
      server.next.push('slow');
      await press('GM only');
      await ask('“In the cellar”');
      await tap(box('Nim Ashe'));
      await press('Everyone');
      await wait();

      expect(server.setAudience).toHaveBeenCalledOnce();
      expect(stored().audience).toEqual(GM);
    });

    it('takes no choice after a box, and says all of it once', async () => {
      await render({ audience: ALL, parts: [{ id: 'cellar', heading: 'In the cellar', text: '', audience: some(7, 8, 9) }] });
      await ask('“In the cellar”');
      server.next.push('slow', 'slow');
      await tap(box('Tam Reed'));
      await tap(box('Nim Ashe'));
      await press('Everyone');
      await wait();
      expect(message()).toBe('');
      expect(signOf('“In the cellar”')).toBe('Saving');
      await wait();

      expect(audienceOf('cellar')).toEqual(some(9));
      expect(message()).toBe('“In the cellar” is hidden from Tam Reed and Nim Ashe. Tam Reed and Nim Ashe still have the name of the page.');
      await press('Undo');
      expect(audienceOf('cellar')).toEqual(some(7, 8, 9));
    });

    it('undoes all of it before anything that is written meanwhile is saved', async () => {
      await render({ audience: ALL, parts: [{ id: 'cellar', heading: 'In the cellar', text: 'Barrels', audience: some(7, 8, 9) }] });
      await ask('“In the cellar”');
      server.next.push('slow', 'slow');
      await tap(box('Tam Reed'));
      await tap(box('Nim Ashe'));
      await wait(2200);
      expect(audienceOf('cellar')).toEqual(some(9));

      const undoAudience = server.undoAudience.getMockImplementation()!;
      server.undoAudience.mockImplementation((...args) => undoAudience(...args).pipe(delay(1000)));
      await press('Undo');
      // The news of it is quicker than the answer.
      await changeElsewhere(() => undefined);
      await press('Edit');
      const area = host.querySelector('textarea')!;
      area.value = 'It was the duke.';
      area.dispatchEvent(new Event('input'));
      await settle();
      await press('Save');
      await wait(2200);

      expect(server.undoAudience).toHaveBeenCalledTimes(2);
      expect(audienceOf('cellar')).toEqual(some(7, 8, 9));
      expect(stored().parts[0].text).toBe('Barrels');
      expect(host.textContent).toContain('Not saved: who can see this page has changed.');
      expect(host.querySelector('textarea')!.value).toBe('It was the duke.');
    });

    describe('gives only what the GM saw when they chose it', () => {
      const SECRET = 'It was the duke.';
      /** It is done at once, but the answer takes a second, and the news of it is faster. */
      const answerLate = (name: 'setAudience' | 'updatePage') => {
        const real = server[name].getMockImplementation()! as (...args: unknown[]) => ReturnType<typeof server.setAudience>;
        (server[name] as unknown as { mockImplementation(fake: (...args: unknown[]) => unknown): void }).mockImplementation((...args) => real(...args).pipe(delay(1000)));
      };
      const readByNim = () => firstValueFrom(server.getPage(7, 'inn', 8)).then(({ parts }) => parts.map(({ text }) => text), () => null);
      async function writeSecret(isHidden: boolean): Promise<void> {
        await press('Edit');
        const area = host.querySelector('textarea')!;
        area.value = SECRET;
        area.dispatchEvent(new Event('input'));
        await settle();
        if (isHidden) {
          area.focus();
          area.setSelectionRange(0, SECRET.length);
          await settle();
          await press('Hide the selected lines');
        }
        await press('Save');
      }

      it.each([['hidden', true], ['written', false]])('also with a box that was ticked before something was %s', async (_, isHidden) => {
        await render({ audience: ALL, parts: [{ id: 'cellar', heading: 'In the cellar', text: 'Barrels', audience: some(7) }] });
        await ask('“In the cellar”');
        answerLate('setAudience');
        await tap(box('Tam Reed'));
        await tap(box('Nim Ashe'));
        await changeElsewhere(() => undefined);
        await press('Close');
        await writeSecret(isHidden);
        await wait(5000);

        expect(stored().parts.map(({ text }) => text)).toEqual([SECRET]);
        expect(await readByNim()).toEqual([]);
        expect(message()).toBe('Not shared: this has changed in the meantime. Check it, then share again.');
      });

      it.each<[string, boolean, readonly string[] | null, string]>([
        ['refuses to open it for something hidden since', true, null, 'The page is saved, but not shared: it has changed in the meantime. Check it, then share again.'],
        // The second save has the choice of the first, and the text is the one in the editor.
        ['opens it for what was written since, once that is saved', false, [SECRET], 'Nim Ashe can see “In the cellar” now, and the name of its page.'],
      ])('also when a page opens after a save: %s', async (_, isHidden, readBy, words) => {
        await render({}, LAPTOP);
        await press('Edit');
        await ask('In the cellar');
        await tap(box('Nim Ashe'));
        await press('Close');
        answerLate('updatePage');
        await press('Save');
        await changeElsewhere(() => undefined);
        for (const pageId of ['silas', 'inn']) {
          view.way.set({ at: { kind: 'page', pageId }, trail: [] });
          await settle();
        }
        await writeSecret(isHidden);
        await wait(5000);

        expect(stored().parts.map(({ text }) => text)).toContain(SECRET);
        expect(await readByNim()).toEqual(readBy);
        expect(message()).toBe(words);
      });
    });

    it('gives nothing to a player who was ticked and taken off again meanwhile', async () => {
      await render();
      await ask('“In the cellar”');
      server.next.push('slow', 'slow');
      for (const name of ['Tam Reed', 'Nim Ashe', 'Nim Ashe']) await tap(box(name));
      await wait();

      expect(server.setAudience.mock.calls.map(([, { audience, openPage }]) => [audience, openPage])).toEqual([[some(7), true]]);
      expect([stored().audience, audienceOf('cellar'), pageSign()]).toEqual([some(7), some(7), 'Tam Reed']);
      expect(message()).toBe('Tam Reed can see “In the cellar” now, and the name of its page.');
    });

    it('sends the last wish with the answer, and opens the page only if that gives something', async () => {
      await render({ audience: some(7), parts: [{ id: 'cellar', heading: 'In the cellar', text: '', audience: some(7) }] });
      await ask('“In the cellar”');
      server.next.push('slow');
      for (const name of ['Nim Ashe', 'kim', 'Tam Reed', 'Nim Ashe']) await tap(box(name));
      await wait();
      expect(server.setAudience.mock.calls.map(([, { audience, openPage }]) => [audience, openPage])).toEqual([[some(7, 8), true], [some(9), true]]);
      expect(message()).toBe('kim can see “In the cellar” now, and the name of its page. It is hidden from Tam Reed. Tam Reed and Nim Ashe still have the name of the page.');

      server.setAudience.mockClear();
      server.next.push('slow');
      for (const name of ['Nim Ashe', 'Nim Ashe', 'kim']) await tap(box(name));
      await wait();
      expect(server.setAudience.mock.calls.map(([, { audience, openPage }]) => [audience, openPage])).toEqual([[some(9, 8), true], [GM, false]]);
    });

    it('never opens the page with a box that is taken off', async () => {
      await render({ audience: some(7, 8) });
      await ask('“In the cellar”');
      // Another device has hidden the page, and the news isn't here yet.
      server.pages.set('inn', { ...stored(), audience: GM });
      await tap(box('Nim Ashe'));

      expect(stored().audience).toEqual(GM);
    });

    /** Reaches the server after a second, but its answer doesn't come back. */
    function loseSlowly(): void {
      const setAudience = server.setAudience.getMockImplementation()!;
      server.setAudience.mockImplementationOnce((...args) => timer(1000).pipe(
        switchMap(() => setAudience(...args)), switchMap(() => throwError(() => new HttpErrorResponse({ status: 0 })))));
    }

    it('takes a player off after all if the answer to the tick was lost', async () => {
      await render();
      await ask('“In the cellar”');
      loseSlowly();
      await tap(box('Nim Ashe'));
      await tap(box('Nim Ashe'));
      await wait();

      expect(server.setAudience.mock.calls.map(([, { audience, openPage }]) => [audience, openPage])).toEqual([[some(8), true], [GM, false]]);
      expect([audienceOf('cellar'), signOf('“In the cellar”')]).toEqual([GM, 'GM only']);
      expect(message()).toBe('“In the cellar” is hidden from everyone. Nim Ashe still has the name of the page.');
    });

    it('gives nobody anything that way, and takes nothing that was given elsewhere', async () => {
      await render();
      await ask('“In the cellar”');
      loseSlowly();
      for (const name of ['Nim Ashe', 'Nim Ashe', 'kim']) await tap(box(name));
      await wait();
      expect(audienceOf('cellar')).toEqual(GM);

      server.setAudience.mockClear();
      loseSlowly();
      await tap(box('Nim Ashe'));
      await tap(box('Nim Ashe'));
      server.getGmPage.mockImplementationOnce(() => {
        server.changeElsewhere('inn', { parts: stored().parts.map(part => ({ ...part, audience: some(7, 8) })) });
        return throwError(() => new HttpErrorResponse({ status: 0 }));
      });
      await wait();
      await changeElsewhere(() => undefined);
      expect(server.setAudience).toHaveBeenCalledOnce();
      expect(audienceOf('cellar')).toEqual(some(7, 8));
    });

    it('gives a part to nobody whom the window did not name', async () => {
      await render({ parts: [{ id: 'cellar', heading: 'In the cellar', text: '', audience: GM }] });
      await ask('“In the cellar”');
      // Given to everyone on another device, and the news isn't here yet.
      server.pages.set('inn', { ...stored(), audience: ALL });
      await press('Same as the page');

      expect(audienceOf('cellar')).toEqual(GM);
      expect(pageSign()).toBe('Everyone');
      expect(message()).toBe('Not shared: this has changed in the meantime. Check it, then share again.');
    });

    it('says in the list too that it is being saved', async () => {
      await render({}, LAPTOP);
      await ask('“The inn”');
      server.next.push('slow');
      await press('Everyone');

      expect([pageSign(), listSign()]).toEqual(['Saving', 'Saving']);
    });

    it('tells of a failure although an "Undo" came before it', async () => {
      await render();
      await ask('“The inn”');
      await tap(box('Tam Reed'));
      server.next.push('slow', 'lost');
      await press('Undo');
      await tap(box('kim'));
      expect(server.setAudience).toHaveBeenCalledOnce();
      await wait();
      await tap(box('kim'));

      expect(stored().audience).toEqual(some(9));
      expect(message()).toBe('kim can see “The inn” now.');
      expect(pageSign()).toBe('kim');
    });
  });

  describe('a tap that was not meant', () => {
    it('does not undo with the tap after another one', async () => {
      await render();
      await ask('“The inn”');
      await press('Everyone');
      await tapSoon(button('Undo'));
      expect(stored().audience).toEqual(ALL);

      await press('Undo');
      expect(stored().audience).toEqual(GM);
    });

    it('keeps the players as they were until the window is opened again', async () => {
      const rows = () => Array.from(document.querySelectorAll('[role=checkbox]'), row => /Tam|Nim|kim|Abel/.exec(row.textContent!)![0]);
      await render();
      await ask('“The inn”');
      const [sam, , kim] = server.players;
      await changeElsewhere(() => (server.players = [{ userId: 10, name: 'abe', characterNames: ['Abel'] }, kim, sam]));
      expect(rows()).toEqual(['Tam', 'Nim', 'kim']);
      expect(box('Nim Ashe').getAttribute('aria-disabled')).toBe('true');
      await tap(box('Nim Ashe'));
      expect(server.setAudience).not.toHaveBeenCalled();

      await press('Close');
      await ask('“The inn”');
      expect(rows()).toEqual(['Abel', 'kim', 'Tam']);
    });

    it('does nothing at a row that has just moved there', async () => {
      const top = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
      await render();
      await ask('“The inn”');
      for (const [y, row] of [[52, box('Tam Reed')], [104, button('Everyone')]] as const) {
        // One second after the last tap, and 200 ms after the row came there.
        top.mockReturnValue({ top: y } as DOMRect);
        now = at + 800;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        await tapSoon(row, 1000);
      }
      expect(server.setAudience).not.toHaveBeenCalled();
    });

    it('has the same choices whoever sees the page', async () => {
      await render();
      const labels = () => Array.from(document.querySelectorAll('.popover .choice'), row => row.querySelector('.words')?.firstChild?.textContent?.trim() ?? 'player');
      await ask('“In the cellar”');
      const before = labels();
      expect(before).toEqual(['Everyone', 'Same as the page', 'Always GM only', 'player', 'player', 'player']);
      await tap(box('Tam Reed'));

      expect(stored().audience).toEqual(some(7));
      expect(labels()).toEqual(before);
      await changeElsewhere(() => server.changeElsewhere('inn', { audience: ALL }));
      expect(labels()).toEqual(before);
      await press('Close');

      await ask('“In the cellar”');
      expect(labels()).toEqual(['Everyone', 'GM only', 'player', 'player', 'player']);
    });

    /** When the last tap was. */
    let at = 0;
    const watch = (event: Event) => (at = event.timeStamp);
    beforeEach(() => document.addEventListener('click', watch, { capture: true }));
    afterEach(() => document.removeEventListener('click', watch, { capture: true }));

    async function tapSoon(element: Element, ms = 150): Promise<void> {
      const event = new MouseEvent('click', { bubbles: true, detail: 1 });
      Object.defineProperty(event, 'timeStamp', { value: at + ms });
      element.dispatchEvent(event);
      await settle();
    }

    it('shares nothing with the second tap of two on the button that opens the window', async () => {
      await render();
      await ask('“The inn”');
      await tapSoon(button('Everyone'));
      await tapSoon(box('Tam Reed'));
      expect(server.setAudience).not.toHaveBeenCalled();

      await press('Everyone');
      expect(server.setAudience).toHaveBeenCalledOnce();
    });

    it('ticks a player once for a double tap, and the next one right after', async () => {
      await render();
      await ask('“The inn”');
      clickTwice(box('Tam Reed'), 'finger');
      await settle();
      expect(stored().audience).toEqual(some(7));

      await tap(box('Nim Ashe'));
      await tapSoon(box('kim'));
      expect(stored().audience).toEqual(some(7, 8, 9));
    });

    it('does nothing at a player who was changed on another device a moment ago', async () => {
      await render({ audience: some(7) });
      await ask('“The inn”');
      // The next tap comes one second after the last one.
      now = at + 800;
      await changeElsewhere(() => server.pages.set('inn', { ...stored(), audience: GM }));
      expect(isTicked('Tam Reed')).toBe(false);
      await tap(box('Tam Reed'));
      expect(stored().audience).toEqual(GM);

      await tap(box('Tam Reed'));
      expect(stored().audience).toEqual(some(7));
    });

    describe('in a window behind which the page changes on another device', () => {
      const says = () => inPopover()!.textContent!.includes('This page has changed in the meantime.');
      const change = (text: string) => changeElsewhere(() => server.pages.set('inn', {
        ...stored(), parts: stored().parts.map(part => (part.id === 'cellar' ? { ...part, text } : part)),
      }));

      it.each<[string, string, () => Element]>([
        ['an option', 'Who sees “The inn”', () => button('Everyone', inPopover()!)],
        ['an option for a part', 'Who sees “In the cellar”', () => button('Everyone', inPopover()!)],
        ['a box', 'Who sees “The inn”', () => box('Tam Reed')],
        ['the button', 'Show “The inn”', () => button('Share with everyone and show')],
      ])('counts %s only once the GM can have read so', async (_, opener, choice) => {
        await render();
        await press(opener);
        expect(says()).toBe(false);
        for (const text of ['It was the duke.', 'It was the spy.']) {
          now = at + 500;
          await change(text);
          expect(says()).toBe(true);
          await tapSoon(choice(), 1400);
          expect(stored().audience).toEqual(GM);
        }
        await tapSoon(choice(), 1000);
        expect(stored().audience).not.toEqual(GM);
      });

      it('names what goes with the page as it is now', async () => {
        await render({ parts: [{ id: 'cellar', text: 'Barrels', audience: ALL }] });
        await ask('“The inn”');
        expect(inPopover()!.textContent).toContain('Goes with the page: “Barrels”.');
        await change('It was the duke.');

        expect(says()).toBe(true);
        expect(inPopover()!.textContent).toContain('Goes with the page: “It was the duke”.');
      });

      it('counts no tap right after something else goes with the page', async () => {
        await render({ parts: [{ id: 'cellar', heading: 'In the cellar', text: '', audience: ALL }, { id: 'roof', heading: 'On the roof', text: '', audience: GM }] });
        await ask('“The inn”');
        now = at + 1000;
        await changeElsewhere(() => server.pages.set('inn', { ...stored(), parts: stored().parts.map(part => ({ ...part, audience: ALL })) }));
        expect(inPopover()!.textContent).toContain('Goes with the page: “In the cellar”, “On the roof”.');
        await tapSoon(button('Everyone', inPopover()!), 1200);
        expect(stored().audience).toEqual(GM);
        await tapSoon(button('Everyone', inPopover()!), 1000);
        expect(stored().audience).toEqual(ALL);
      });

      it('says nothing of another part, or of who sees it, or of what the GM does here', async () => {
        await render({ audience: ALL });
        await ask('“On the roof”');
        await change('It was the duke.');
        await changeElsewhere(() => server.pages.set('inn', { ...stored(), parts: stored().parts.map(part => ({ ...part, audience: some(9) })) }));
        await tap(box('Tam Reed'));
        expect(says()).toBe(false);
        expect(audienceOf('roof')).toEqual(some(9, 7));
      });

      it('says so after a tick that was refused for it', async () => {
        await render({ audience: ALL });
        await ask('“In the cellar”');
        server.getGmPage.mockImplementationOnce(server.getGmPage.getMockImplementation()!).mockReturnValue(NEVER);
        server.pages.set('inn', { ...stored(), parts: stored().parts.map(part => ({ ...part, text: 'It was the duke.', audience: GM })) });
        await tap(box('Tam Reed'));
        expect(audienceOf('cellar')).toEqual(GM);
        expect(says()).toBe(true);
      });
    });

    it('shares nothing when the window is closed', async () => {
      await render();
      await ask('“The inn”');
      await press('Close');

      expect(inPopover()).toBeNull();
      expect(server.setAudience).not.toHaveBeenCalled();
    });
  });

  describe('undoing', () => {
    it('puts back exactly what was before, and does not offer to give it again', async () => {
      await render();
      const before = stored();
      await ask('“In the cellar”');
      await tap(box('Tam Reed'));
      await press('Undo');

      expect(stored()).toEqual(before);
      expect(message()).toBe('“In the cellar” is hidden from everyone.');
      expect(hasButton('Undo')).toBe(false);
    });

    it('gives back what was taken, and can take that back again', async () => {
      await render({ audience: some(7, 8) });
      await ask('“The inn”');
      await press('GM only');
      expect(message()).toBe('“The inn” is hidden from everyone.');
      await press('Undo');

      expect(stored().audience).toEqual(some(7, 8));
      expect(message()).toBe('Tam Reed and Nim Ashe can see “The inn” now.');
      expect(hasButton('Undo')).toBe(true);
    });

    it('says so when the page was changed since, and shows what is true', async () => {
      await render();
      await ask('“The inn”');
      await press('Everyone');
      server.pages.set('inn', { ...stored(), audience: some(8) });
      await press('Undo');

      expect(message()).toBe('Not undone: this page was changed in the meantime.');
      expect(pageSign()).toBe('Nim Ashe');
    });

    it('is no longer offered once the GM writes or goes elsewhere', async () => {
      await render();
      await ask('“The inn”');
      await press('Everyone');
      await press('Edit');
      expect(hasButton('Undo')).toBe(false);
      await press('Cancel');
      expect(hasButton('Undo')).toBe(false);

      await ask('“The inn”');
      await press('GM only');
      expect(hasButton('Undo')).toBe(true);
      await press('Back to');
      expect(hasButton('Undo')).toBe(false);
    });

    it('goes after some seconds, but not from under the pointer', async () => {
      vi.useFakeTimers();
      await render();
      await ask('“The inn”');
      await press('Everyone');
      const line = host.querySelector('app-journal-sharing-message')!;
      line.dispatchEvent(new Event('mouseenter'));
      await vi.advanceTimersByTimeAsync(20_000);
      expect(message()).not.toBe('');

      line.dispatchEvent(new Event('mouseleave'));
      await vi.advanceTimersByTimeAsync(6_500);
      expect(message()).toBe('');
    });
  });

  describe('without a good answer', () => {
    it('says that nothing has changed if the server refused', async () => {
      await render();
      await ask('“The inn”');
      server.next.push(400);
      await press('Everyone');

      expect(pageSign()).toBe('GM only');
      expect(message()).toBe('Couldn’t save who sees “The inn”. Nothing has changed.');
    });

    it('finds out what happened when only the answer was lost', async () => {
      await render({ audience: ALL });
      await ask('“The inn”');
      server.next.push('lost');
      await press('GM only');
      expect(pageSign()).toBe('GM only');
      expect(message()).toBe('“The inn” is hidden from everyone.');

      await ask('“The inn”');
      server.next.push(0);
      await press('Everyone');
      expect(pageSign()).toBe('GM only');
      expect(message()).toBe('Couldn’t save who sees “The inn”.');
    });

    it('corrects the list with what the page says, also if the lists don’t come', async () => {
      await render({}, LAPTOP);
      server.getGmIndex.mockReturnValue(NEVER);
      await ask('“The inn”');
      server.next.push('lost');
      await press('Everyone');

      expect([pageSign(), listSign()]).toEqual(['Everyone', 'Everyone']);
    });

    it('claims nothing until the server can be reached again', async () => {
      await render({ audience: ALL }, LAPTOP);
      const getGmPage = server.getGmPage.getMockImplementation()!;
      await ask('“In the cellar”');
      server.next.push('lost');
      server.getGmPage.mockImplementation(() => throwError(() => new HttpErrorResponse({ status: 0 })));
      await press('GM only');

      expect([pageSign(), signOf('“In the cellar”')]).toEqual(['Not known', 'Not known']);
      expect(host.querySelector('.thing[aria-current] app-journal-audience-mark')!.textContent!.trim()).toBe('Not known');
      expect(host.querySelector('.part--hidden')).toBeNull();
      expect(message()).toBe('No answer. It isn’t known who sees “In the cellar” now.');
      expect(live.checkSoon).toHaveBeenCalled();
      await ask('“In the cellar”');
      expect([isTicked('Tam Reed'), button('Everyone').getAttribute('aria-pressed')]).toEqual([false, 'false']);
      await tap(box('Tam Reed'));
      await press('Everyone');
      expect(server.setAudience).toHaveBeenCalledOnce();
      expect(document.body.textContent!.match(/No answer|No connection/g)).toHaveLength(1);

      server.getGmPage.mockImplementation(getGmPage);
      await changeElsewhere(() => undefined);
      expect([pageSign(), signOf('“In the cellar”')]).toEqual(['Everyone', 'GM only']);
      expect(message()).toBe('“In the cellar” is hidden from everyone.');
    });

    it('follows a change from another device', async () => {
      await render();
      await changeElsewhere(() => server.pages.set('inn', { ...stored(), audience: some(8) }));

      expect(pageSign()).toBe('Nim Ashe');
    });
  });

  describe('in the editor', () => {
    const save = () => press('Save');

    it('gives a part to a player with the save, and its page after it', async () => {
      await render();
      await press('Edit');
      await ask('In the cellar');
      await tap(box('Tam Reed'));
      expect(server.setAudience).not.toHaveBeenCalled();
      expect(signOf('In the cellar')).toBe('Tam Reed once you save');
      await press('Close');
      await save();

      expect(stored().audience).toEqual(some(7));
      expect([audienceOf('cellar'), audienceOf('roof')]).toEqual([some(7), GM]);
      expect(message()).toBe('Tam Reed can see “In the cellar” now, and the name of its page.');
      await press('Undo');
      expect([stored().audience, audienceOf('cellar'), audienceOf('roof')]).toEqual([GM, ALL, ALL]);
    });

    describe('with "Undo" after a save that hid something, too', () => {
      const cellarAndRoof = (cellar: JournalAudience, roof: JournalAudience) => (
        { parts: [{ id: 'cellar', heading: 'In the cellar', text: 'Barrels', audience: cellar }, { id: 'roof', heading: 'On the roof', text: 'Tiles', audience: roof }] });

      it.each<[string, JournalAudience, () => Promise<void>, JournalAudience]>([
        ['from everyone', ALL, () => press('GM only', inPopover()!), GM],
        ['from one of two', some(7, 8), () => tap(box('Nim Ashe')), some(7)],
      ])('takes back what it gave, and leaves hidden what it hid: %s', async (_, before, hide, after) => {
        await render({ audience: ALL, ...cellarAndRoof(before, GM) });
        await press('Edit');
        await ask('In the cellar');
        await hide();
        if (inPopover()) await press('Close');
        await ask('On the roof');
        await press('Everyone', inPopover()!);
        await save();
        expect(message()).toBe('Everyone can see “On the roof” now.');

        await press('Undo');
        expect(message()).toBe('“On the roof” is hidden from everyone.');
        expect([audienceOf('cellar'), audienceOf('roof')]).toEqual([after, GM]);
      });

      it('leaves it hidden for when the page is shared, if nobody had that before', async () => {
        await render(cellarAndRoof(ALL, ALL));
        await press('Edit');
        await ask('In the cellar');
        await press('Always GM only', inPopover()!);
        await ask('On the roof');
        await tap(box('Tam Reed'));
        await press('Close');
        await save();
        expect(message()).toBe('Tam Reed can see “On the roof” now, and the name of its page.');

        await press('Undo');
        expect([stored().audience, audienceOf('cellar'), audienceOf('roof')]).toEqual([GM, GM, ALL]);
      });

      it('takes back what went from one player to another, and gives it back to nobody', async () => {
        await render({ audience: ALL, ...cellarAndRoof(some(7), GM) });
        await press('Edit');
        await ask('In the cellar');
        await tap(box('Tam Reed'));
        await tap(box('Nim Ashe'));
        await press('Close');
        await save();

        expect(message()).toContain('Nim Ashe can see “In the cellar” now. It is hidden from Tam Reed.');
        await press('Undo');
        expect(message()).toContain('“In the cellar” is hidden from everyone.');
        expect(audienceOf('cellar')).toEqual(GM);
      });
    });

    it('gives several parts, each to its own', async () => {
      await render();
      await press('Edit');
      await ask('In the cellar');
      await tap(box('Tam Reed'));
      await tap(box('Nim Ashe'));
      await press('Close');
      await ask('On the roof');
      await tap(box('Tam Reed'));
      await press('Close');
      await save();

      expect([audienceOf('cellar'), audienceOf('roof')]).toEqual([some(7, 8), some(7)]);
      expect(message()).toBe('2 parts can be seen by more players now.');
    });

    it('sends who is ticked, also if that is who it was', async () => {
      await render({ audience: ALL });
      await press('Edit');
      await ask('In the cellar');
      await tap(box('Tam Reed'));
      expect(signOf('In the cellar')).toBe('Nim Ashe, kim once you save');
      await tap(box('Tam Reed'));
      // No longer those who join later.
      expect(signOf('In the cellar')).toBe('3 characters once you save');
      await press('Close');
      await save();

      expect(audienceOf('cellar')).toEqual(some(8, 9, 7));
      expect(message()).toBe('');
    });

    it('offers the same for a part in the editor, once everyone has the page', async () => {
      await render({ audience: ALL });
      await press('Edit');
      await ask('In the cellar');
      expect(hasButton('Same as the page')).toBe(false);
      expect(button('Everyone', inPopover()!).getAttribute('aria-pressed')).toBe('true');
      await press('GM only');
      expect(signOf('In the cellar')).toBe('GM only once you save');
      await ask('In the cellar');
      await press('Everyone', inPopover()!);
      expect(host.textContent).not.toContain('once you save');
      await save();
      expect(audienceOf('cellar')).toEqual(ALL);
    });

    it('offers “Everyone” for a part in the editor only once everyone has the page, and moves no row while the window is open', async () => {
      await render({ audience: some(7) });
      await press('Edit');
      await ask('In the cellar');
      const both = () => ['Everyone Also players who join later', 'Same as the page'].map(name => hasButton(name));
      expect(both()).toEqual([false, true]);
      await changeElsewhere(() => server.changeElsewhere('inn', { audience: ALL }));
      expect(both()).toEqual([false, true]);
      await press('Close');
      await ask('In the cellar');
      expect(both()).toEqual([true, false]);
    });

    it('says nothing about a save that only hides, as the page shows it', async () => {
      await render({ audience: ALL });
      await press('Edit');
      await ask('In the cellar');
      await press('GM only');
      expect(signOf('In the cellar')).toBe('GM only once you save');
      await save();

      expect(audienceOf('cellar')).toEqual(GM);
      expect(message()).toBe('');
    });

    /** Leaves the editor with a draft, and comes back to the page. */
    async function leaveDraft(): Promise<void> {
      const { at } = view.way();
      view.way.set({ at: { kind: 'page', pageId: 'silas' }, trail: [] });
      await settle();
      view.way.set({ at, trail: [] });
      await settle();
    }
    async function type(text: string, at: number): Promise<void> {
      const area = host.querySelectorAll('textarea')[at];
      area.value = text;
      area.dispatchEvent(new Event('input'));
      await settle();
    }

    it('keeps a new part hidden that was "GM only" when it was written, also on a page that is hidden by now', async () => {
      await render({ audience: ALL });
      await press('Edit');
      await press('Add a part');
      expect(signOf('this part')).toBe('GM only');
      await type('It was the duke.', 2);
      await leaveDraft();
      await ask('“The inn”');
      await press('GM only');
      await press('Edit');
      expect(signOf('this part')).toBe('Always GM only once you save');
      await save();

      expect(stored().parts.at(-1)).toMatchObject({ text: 'It was the duke.', audience: GM });
    });

    it('saves nothing for others than the signs say, and shows who they are', async () => {
      await render();
      await press('Edit');
      await type('It was the duke.', 0);
      // Given to everyone on another device, and the news isn't here yet.
      server.pages.set('inn', { ...stored(), audience: ALL });
      expect(signOf('In the cellar')).toBe('Same as the page');
      await save();
      expect(stored().parts[0].text).toBe('Barrels');
      expect(signOf('In the cellar')).toBe('Everyone');
      expect(host.textContent).toContain('Not saved: who can see this page has changed. Check it, then save again.');
      expect(host.querySelector('textarea')!.value).toBe('It was the duke.');

      await save();
      expect(stored().parts[0].text).toBe('It was the duke.');
    });

    describe('once others can see the page', () => {
      const pass = async (ms: number) => void await vi.advanceTimersByTimeAsync(ms);

      /** On one clock with what is on screen. */
      function clickSave(): void {
        button('Sav').dispatchEvent(atSpecTime(new MouseEvent('click', { bubbles: true, cancelable: true })));
      }

      /** "Save" was tapped on a page that was given to everyone on another device. */
      async function saveUnaware(answerMs: number): Promise<void> {
        vi.useFakeTimers();
        await render();
        await press('Edit');
        await type('It was the duke.', 0);
        server.pages.set('inn', { ...stored(), audience: ALL });
        const updatePage = server.updatePage.getMockImplementation()!;
        server.updatePage.mockImplementation((...args) => timer(answerMs).pipe(switchMap(() => updatePage(...args))));
        clickSave();
      }

      it.each([[120, 50], [250, 50], [400, 50], [700, 50], [700, 600], [1300, 1000]])('takes no second tap %i ms after the first, with an answer after %i ms', async (apart, answerMs) => {
        await saveUnaware(answerMs);
        await pass(apart);
        clickSave();
        await pass(1500);
        expect(host.textContent).toContain('Not saved: who can see this page has changed.');
        expect(stored().parts[0].text).toBe('Barrels');

        clickSave();
        await pass(1500);
        expect(stored().parts[0].text).toBe('It was the duke.');
      });

      it('does not save while Enter is held down', async () => {
        await saveUnaware(50);
        for (let i = 0; i < 30; i++) {
          await pass(100);
          // The browser clicks a button with each of these that nobody stops.
          if (button('Sav').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }))) clickSave();
        }
        await pass(1500);

        expect(stored().parts[0].text).toBe('Barrels');
      });
    });

    it('does the same after "Everyone" had no answer', async () => {
      await render();
      const getGmPage = server.getGmPage.getMockImplementation()!;
      await ask('“The inn”');
      server.next.push('lost');
      server.getGmPage.mockImplementation(() => throwError(() => new HttpErrorResponse({ status: 0 })));
      await press('Everyone');
      await press('Edit');
      expect(signOf('In the cellar')).toBe('Not known');
      server.getGmPage.mockImplementation(getGmPage);
      await type('It was the duke.', 0);
      await save();

      expect([stored().audience, stored().parts[0].text]).toEqual([ALL, 'Barrels']);
      expect(signOf('In the cellar')).toBe('Everyone');
    });

    it('opens a new page that had arrived and was given to everyone, instead of writing into it', async () => {
      await render({}, LAPTOP);
      await press('New page');
      await press('Place');
      const title = host.querySelector<HTMLInputElement>('label input')!;
      title.value = 'The mill';
      title.dispatchEvent(new Event('input'));
      await type('It is empty.', 0);
      server.next.push('lost');
      await save();
      const [id, page] = [...server.pages].at(-1)!;
      server.pages.set(id, { ...page, audience: ALL });
      await type('Silas did it.', 0);
      await save();

      expect(server.pages.get(id)!.parts[0].text).toBe('It is empty.');
      expect(view.way().at).toMatchObject({ kind: 'page', pageId: id });
      expect(signOf('this part')).toBe('Everyone');
      expect(host.querySelector('textarea')!.value).toBe('Silas did it.');
      expect(host.textContent).toContain('Not saved: who can see this page has changed.');
      await save();
      expect(server.pages.get(id)!.parts[0].text).toBe('Silas did it.');
    });

    it('keeps a part hidden that was meant for the page on another device, while nobody has that', async () => {
      await render({ parts: [{ id: 'cellar', heading: 'In the cellar', text: '', audience: GM }] });
      await press('Edit');
      server.pages.set('inn', { ...stored(), parts: stored().parts.map(part => ({ ...part, audience: ALL })) });
      expect(signOf('In the cellar')).toBe('Always GM only');
      await type('It was the duke.', 0);
      await save();

      expect(stored().parts).toMatchObject([{ text: 'It was the duke.', audience: GM }]);
    });

    it('leaves a part open that it shows as open by now', async () => {
      await render({ audience: ALL, parts: [{ id: 'cellar', heading: 'In the cellar', text: '', audience: GM }] });
      await press('Edit');
      await type('Barrels', 0);
      await changeElsewhere(() => server.pages.set('inn', { ...stored(), parts: stored().parts.map(part => ({ ...part, audience: ALL })) }));
      expect(signOf('In the cellar')).toBe('Everyone');
      await save();

      expect(audienceOf('cellar')).toEqual(ALL);
    });

    it('opens no page for those who only keep a part', async () => {
      await render({ audience: some(7, 8) });
      await press('Edit');
      await ask('In the cellar');
      await tap(box('Nim Ashe'));
      await press('Close');
      await leaveDraft();
      await ask('“The inn”');
      await press('GM only');
      await press('Edit');
      expect(host.textContent).toContain('Tam Reed will see it once they have the page.');
      await save();

      expect([stored().audience, audienceOf('cellar')]).toEqual([GM, some(7)]);
      expect(message()).toBe('');
    });

    it('opens the page only for whom a part was given to, and names the others after that', async () => {
      await render({ audience: some(7, 8) });
      await press('Edit');
      await ask('In the cellar');
      await tap(box('Nim Ashe'));
      await tap(box('kim'));
      await press('Close');
      expect(signOf('In the cellar')).toBe('Tam Reed, kim once you save');
      await leaveDraft();
      await ask('“The inn”');
      await press('GM only');
      await press('Edit');
      expect(signOf('In the cellar')).toBe('kim once you save');
      expect(host.textContent).toContain('Tam Reed will see it once they have the page.');
      await save();

      expect([stored().audience, audienceOf('cellar'), audienceOf('roof')]).toEqual([some(9), some(7, 9), GM]);
      expect(message()).toBe('kim can see “In the cellar” now, and the name of its page.');
      await press('Undo');
      expect([stored().audience, audienceOf('cellar')]).toEqual([GM, ALL]);
    });

    it('claims nothing while who sees the page is not known', async () => {
      await render();
      const getGmPage = server.getGmPage.getMockImplementation()!;
      await ask('“The inn”');
      server.next.push('lost');
      server.getGmPage.mockImplementation(() => throwError(() => new HttpErrorResponse({ status: 0 })));
      await press('Everyone');
      await press('Edit');
      expect(signOf('In the cellar')).toBe('Not known');

      server.getGmPage.mockImplementation(getGmPage);
      await changeElsewhere(() => undefined);
      expect(signOf('In the cellar')).toBe('Everyone');
    });

    it('claims nothing after a save without an answer, there and on the page', async () => {
      await render({ audience: ALL, parts: [{ id: 'cellar', heading: 'In the cellar', text: 'Barrels', audience: GM }] }, LAPTOP);
      await press('Edit');
      await ask('In the cellar');
      await press('Everyone', inPopover()!);
      expect(signOf('In the cellar')).toBe('Everyone once you save');
      server.next.push('lost');
      server.getGmPage.mockImplementation(() => throwError(() => new HttpErrorResponse({ status: 0 })));
      await save();
      expect([signOf('In the cellar'), listSign()]).toEqual(['Not known', 'Not known']);

      await ask('In the cellar');
      await press('GM only');
      expect(signOf('In the cellar')).toBe('Not known');
      expect(host.textContent).toContain('GM only once you save.');
      await press('Cancel');
      await press('Discard');
      expect(signOf('“In the cellar”')).toBe('Not known');
    });

    it('still warns of a link when the window is closed late', async () => {
      vi.useFakeTimers();
      await render({ audience: ALL, parts: [{ id: 'cellar', heading: 'In the cellar', text: 'Ask [him](page:silas).', audience: GM }] });
      await ask('“In the cellar”');
      await tap(box('Tam Reed'));
      expect(message()).not.toContain('can’t open');
      await vi.advanceTimersByTimeAsync(60_000);
      await press('Close');

      expect(message()).toContain('Tam Reed can read “him” in it, but can’t open that page.');
      await vi.advanceTimersByTimeAsync(20_000);
      expect(message()).toBe('');
    });

    it('offers no "Undo" for what was answered while the GM writes', async () => {
      vi.useFakeTimers();
      await render();
      await ask('“The inn”');
      server.next.push('slow');
      await press('Everyone');
      await press('Edit');
      await vi.advanceTimersByTimeAsync(1100);
      await press('Cancel');

      expect(message()).toBe('Everyone can see “The inn” now.');
      expect(hasButton('Undo')).toBe(false);
    });

    it('says what a link gives away while it is written', async () => {
      await render({ audience: ALL, parts: [{ id: 'cellar', heading: 'In the cellar', text: 'Ask [him](page:silas).', audience: some(7) }] });
      await press('Edit');

      expect(host.textContent).toContain('Tam Reed can read “him” here, but can’t open that page.');
    });

    it('says that the part was not given if only that failed', async () => {
      await render();
      await press('Edit');
      await ask('In the cellar');
      await tap(box('Tam Reed'));
      await press('Close');
      server.setAudience.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      await save();

      expect(stored().audience).toEqual(GM);
      expect(signOf('“In the cellar”')).toBe('GM only');
      expect(message()).toBe('The page is saved, but not who sees “In the cellar”.');
    });
  });

  describe('as one of the players', () => {
    it('shows only what that player is sent, and leads back with one tap', async () => {
      await render({ audience: some(7), parts: [{ id: 'cellar', text: 'Barrels', audience: ALL }, { id: 'roof', text: 'A secret', audience: GM }] }, LAPTOP);
      await press('More');
      await press('Tam Reed', inPopover()!);

      expect(host.textContent).toContain('As Tam Reed sees it');
      expect(host.textContent).toContain('Barrels');
      expect(host.textContent).not.toContain('A secret');
      expect(host.textContent).not.toContain('Silas');
      expect(buttons().map(nameOf).filter(name => /Edit|New|Who sees|More/.test(name))).toEqual([]);

      await press('Done');
      expect(host.textContent).toContain('A secret');
      expect(view.way().at).toMatchObject({ kind: 'page', pageId: 'inn' });
    });

    it('names the characters without a way to their sheets, which would be the GM’s own view', async () => {
      const getIndex = server.getIndex.getMockImplementation()!;
      const characters = [{ sheetId: 5, name: 'Nim Ashe' }] as JournalIndex['characters'];
      server.getIndex.mockImplementation((...args) => getIndex(...args).pipe(map(index => ({ ...index, characters }))));
      await render({ audience: some(7) }, LAPTOP);
      await press('More');
      await press('Tam Reed', inPopover()!);
      await press('Characters');

      const named = buttons().filter(element => element.textContent!.includes('Nim Ashe'));
      expect(named.length).toBeGreaterThan(0);
      expect(named.every(element => element.matches(':disabled'))).toBe(true);
    });

    it('says that the player can’t see the page that is open', async () => {
      await render({}, LAPTOP);
      await press('More');
      await press('kim');

      expect(host.textContent).toContain('As kim sees it');
      expect(host.textContent).toContain('kim can’t see “The inn”.');
    });

    it('covers the rows above on a phone, and keeps the place there', async () => {
      await render();
      await press('Back to');
      await press('More');
      await press('Nim Ashe');

      expect(view.covers).toBe('top');
      await press('Done');
      expect(view.covers).toBe('none');
      expect(hasButton('More')).toBe(true);
    });

    it('ends when the player leaves the campaign', async () => {
      await render({ audience: ALL }, LAPTOP);
      await press('More');
      await press('Tam Reed');
      await changeElsewhere(() => (server.players = server.players.slice(1)));

      expect(host.textContent).not.toContain('As Tam Reed sees it');
      expect(message()).toBe('Tam Reed isn’t a player in this campaign any more.');
    });

    it('keeps what is being written', async () => {
      await render({}, LAPTOP);
      await press('Edit');
      const text = host.querySelector('textarea')!;
      text.value = 'More barrels';
      text.dispatchEvent(new Event('input'));
      await press('More');
      await press('Tam Reed');
      expect(host.querySelector('textarea')).toBeNull();
      await press('Done');

      expect(host.querySelector('textarea')!.value).toBe('More barrels');
    });
  });
});
