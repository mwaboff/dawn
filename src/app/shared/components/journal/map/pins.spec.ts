import { InteractivityChecker } from '@angular/cdk/a11y';
import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { GmJournalPage, GmJournalPin, JournalAudience, JournalStatus } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { UnsavedChanges } from '../../../services/unsaved-changes.service';
import { FakeJournalServer } from '../../../testing/fake-journal-server';
import { gmJournalPage } from '../../../testing/journal-samples';
import { JournalConnection, JournalLive } from '../journal-live.service';
import { JOURNAL_START, JournalWay } from '../journal-place';
import { JournalView } from '../journal-view/journal-view';
import { FearSharing } from '../table/fear-sharing';
import { GameTable } from '../table/game-table.service';

const GM: JournalAudience = { kind: 'GM' };
const ALL: JournalAudience = { kind: 'ALL' };
const some = (...userIds: number[]): JournalAudience => ({ kind: 'SOME', userIds });
const inn: GmJournalPin = { id: 'inn', x: .25, y: .5, label: 'The inn', sign: 'INN', audience: ALL };
const bell: GmJournalPin = { id: 'bell', x: .75, y: .5, label: 'The bell', sign: 'BELL', audience: GM };

@Component({
  imports: [JournalView],
  template: `<app-journal-view [campaignId]="7" [source]="{ role: 'gm' }" [outside]="outside()" [(way)]="way" />`,
})
class Host {
  readonly outside = signal<string | null>(null);
  readonly way = signal<JournalWay>(JOURNAL_START);
}

describe('The pins of a GM', () => {
  const status = signal<JournalStatus | null>(null);
  const sendPing = vi.fn(() => of(undefined));
  let server: FakeJournalServer;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;

  const one = (selector: string) => document.querySelector<HTMLElement>(selector);
  const area = () => one('app-journal-zoom-area')!;
  const map = () => server.pages.get('harbor')!;
  const stored = (label: string) => map().pins.filter(pin => pin.label === label);
  const title = () => one('h1')!.textContent!.trim();
  const windowTitle = () => one('.popover__title')?.textContent;
  const notice = () => Array.from(one('app-journal-pin-notice')!.querySelectorAll('p, button'), element => element.textContent!.trim()).join(' ');
  const problem = () => one('.popover .problem')?.textContent;
  const labelField = () => document.querySelector<HTMLInputElement>('.popover input[maxlength="80"]')!;
  const placeOf = (id: string) => [one(`[data-pin="${id}"]`)!.style.left, one(`[data-pin="${id}"]`)!.style.top];

  /** Events of jsdom have the real time, and not that of the test. */
  function now<T extends Event>(event: T): T {
    return Object.defineProperty(event, 'timeStamp', { value: performance.now() });
  }
  function pointer(type: string, x: number, y: number, on: EventTarget, pointerType: string, pointerId = 1): void {
    on.dispatchEvent(now(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: 1 }), { pointerId, pointerType })));
  }
  function touch(x: number, y: number, on: Element = area()): void {
    for (const type of ['pointerdown', 'pointerup', 'click']) pointer(type, x, y, on, 'touch');
  }
  async function settle(ms = 20): Promise<void> {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  }
  async function tap(x: number, y: number): Promise<void> {
    touch(x, y);
    await settle(300);
  }
  function button(text: string, within: ParentNode = document): HTMLElement {
    const all = Array.from(within.querySelectorAll<HTMLElement>('button, [role=radio], [role=checkbox]'));
    const nameOf = (element: HTMLElement) => (element.getAttribute('aria-label') ?? element.textContent!).replace(/\s+/g, ' ').trim();
    const found = all.find(element => nameOf(element) === text) ?? all.find(element => nameOf(element).startsWith(text)) ?? all.find(element => element.matches('[role=checkbox]') && nameOf(element).includes(text));
    if (!found) throw new Error(`Nothing to press: ${text}`);
    return found;
  }
  const has = (text: string) => Array.from(document.querySelectorAll('button')).some(element => (element.getAttribute('aria-label') ?? element.textContent!).trim().startsWith(text));
  const click = (element: Element) => element.dispatchEvent(now(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })));
  /** Long after what was pressed before. */
  async function press(text: string, within?: ParentNode): Promise<void> {
    await settle(1100);
    click(button(text, within));
    await settle();
  }
  async function write(label: string): Promise<void> {
    labelField().value = label;
    labelField().dispatchEvent(new Event('input'));
    await settle();
  }
  async function placeNew(x = 200, y = 100): Promise<void> {
    await press('Add a pin');
    await settle(500);
    await tap(x, y);
  }
  async function openCard(text: string): Promise<void> {
    await press(text, area());
  }
  async function changeElsewhere(change: Partial<GmJournalPage>, isKnown = true): Promise<void> {
    server.pages.set('harbor', { ...map(), ...change });
    if (isKnown) status.set({ role: 'GM', revision: `${status()?.revision}+`, hasNews: false });
    await settle();
  }

  async function render(page: Partial<GmJournalPage> = {}): Promise<void> {
    // Without a layout nothing has a size, and so nothing could get the focus.
    vi.spyOn(TestBed.inject(InteractivityChecker), 'isVisible').mockReturnValue(true);
    server.pages.set('harbor', gmJournalPage('harbor', {
      title: 'The harbor', kind: 'MAP', audience: ALL, parts: [], pins: [inn, bell], picture: { id: 'pic', title: '', width: 400, height: 400 }, ...page,
    }));
    TestBed.inject(FearSharing).start(7);
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.way.set({ at: { kind: 'page', pageId: 'harbor' }, trail: [] });
    host = fixture.nativeElement;
    document.body.append(host);
    await settle(1000);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    // A tap on the map would point for everyone.
    localStorage.setItem('oh-sheet:journal-pointed:3', '["map"]');
    sendPing.mockClear();
    status.set(null);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
    server = new FakeJournalServer();
    server.players = [{ userId: 7, name: 'sam', characterNames: [] }, { userId: 8, name: 'ada', characterNames: [] }];
    server.pages.set('cellar', gmJournalPage('cellar', { title: 'The cellar', kind: 'PLACE' }));
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        GameTable, FearSharing,
        { provide: AuthService, useValue: { user: signal({ id: 3 }) } },
        { provide: JournalService, useValue: Object.assign(server, { sendPing }) },
        {
          provide: JournalLive,
          useValue: { status, revision: computed(() => status()?.revision ?? null), connection: signal<JournalConnection>('live'), checkSoon: vi.fn(), pings: NEVER },
        },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    host.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('a new one', () => {
    it('is there with a tap on the spot, a word and “Done”, for the GM only, and nobody is shown the spot', async () => {
      await render();
      await press('Add a pin');
      expect(title()).toMatch(/the spot for the pin/);
      await settle(500);
      await tap(200, 100);
      expect(title()).toBe('The harbor');
      expect(windowTitle()).toBe('New pin');
      expect(document.activeElement).toBe(labelField());
      expect(map().pins).toHaveLength(2);

      await write('The tower');
      expect(one('[data-pin="new"]')!.textContent).toContain('The tower');
      await press('Done');
      expect(windowTitle()).toBeUndefined();
      expect(stored('The tower')).toMatchObject([{ x: .5, y: .25, sign: 'STAR', audience: GM }]);
      expect(sendPing).not.toHaveBeenCalled();
    });

    it('takes the first tap at once, and the second of two taps does nothing', async () => {
      await render();
      await press('Add a pin');
      await settle(500);
      touch(200, 100);
      fixture.detectChanges();
      expect(windowTitle()).toBe('New pin');
      await settle(100);
      touch(200, 100);
      click(one('.popover__shade')!);
      await settle(300);
      expect(windowTitle()).toBe('New pin');
      expect(sendPing).not.toHaveBeenCalled();
    });

    it('lies inside the edge', async () => {
      await render();
      await placeNew(399, 1);
      await write('Corner');
      await press('Done');
      expect(stored('Corner')).toMatchObject([{ x: .985, y: .015 }]);
    });

    it('leaves nothing behind when it is cancelled, before the tap and after it', async () => {
      await render();
      await press('Add a pin');
      await press('Cancel');
      expect(title()).toBe('The harbor');
      await press('Add a pin');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();
      expect(title()).toBe('The harbor');

      await placeNew();
      await write('Nothing');
      await press('Cancel', one('.popover')!);
      expect(one('[data-pin="new"]')).toBeNull();
      expect(server.addPin).not.toHaveBeenCalled();
      expect(TestBed.inject(UnsavedChanges).text()).toBe('');
    });

    it('can lead to a page and have another sign', async () => {
      await render();
      await placeNew();
      const finder = one('.popover input[placeholder]') as HTMLInputElement;
      finder.value = 'cell';
      finder.dispatchEvent(new Event('input'));
      await settle();
      await press('The cellar', one('.popover')!);
      one('.popover input[aria-label="Skull"]')!.click();
      await press('Done');
      expect(map().pins.at(-1)).toMatchObject({ sign: 'SKULL', link: { id: 'cellar' } });
    });

    it('is given to somebody only with “Done”, and then says so', async () => {
      await render();
      await placeNew();
      await write('The tower');
      await press('Who sees this pin');
      await press('Everyone', Array.from(document.querySelectorAll('.popover')).at(-1));
      expect(server.addPin).not.toHaveBeenCalled();
      expect(server.setAudience).not.toHaveBeenCalled();
      await press('Done');
      await settle();
      expect(stored('The tower')).toMatchObject([{ audience: ALL }]);
      expect(server.setAudience).toHaveBeenCalledTimes(1);
      expect(document.body.textContent).toContain('Everyone can see “The tower” now.');
    });

    it('is sent once for two taps on “Done”', async () => {
      await render();
      await placeNew();
      await write('Once');
      server.next.push('slow');
      await settle(1100);
      const done = button('Done');
      click(done);
      await settle(100);
      click(done);
      await settle(1500);
      expect(stored('Once')).toHaveLength(1);
      expect(server.addPin).toHaveBeenCalledTimes(1);
    });

    it('is looked for first after an answer that was lost, and takes what was written since', async () => {
      await render();
      await placeNew();
      await write('Lost');
      server.next.push('lost');
      await press('Done');
      expect(problem()).toBe('Couldn’t save this pin. Nothing you wrote is lost.');
      expect(labelField().value).toBe('Lost');

      await write('Lost and found');
      await press('Done');
      expect(map().pins).toHaveLength(3);
      expect(stored('Lost and found')).toHaveLength(1);
      expect(windowTitle()).toBeUndefined();
    });

    it('stays as it was written without a connection, and is sent with the next “Done”', async () => {
      await render();
      await placeNew();
      await write('No net');
      server.next.push(0);
      await press('Done');
      expect(windowTitle()).toBe('New pin');
      await press('Done');
      expect(stored('No net')).toHaveLength(1);
    });

    it('loses only its link when that page is gone', async () => {
      await render();
      await placeNew();
      const finder = one('.popover input[placeholder]') as HTMLInputElement;
      finder.value = 'cell';
      finder.dispatchEvent(new Event('input'));
      await settle();
      await press('The cellar', one('.popover')!);
      server.pages.delete('cellar');
      await press('Done');
      expect(problem()).toBe('“The cellar” was deleted, so the pin can’t lead there.');
      await press('Done');
      expect(map().pins).toHaveLength(3);
    });
  });

  describe('one that is there', () => {
    it('is changed in its window, with the readers that the screen showed', async () => {
      await render();
      await openCard('The inn');
      await press('Edit', one('.popover')!);
      await write('The old inn');
      await press('Done');
      expect(stored('The old inn')).toMatchObject([{ id: 'inn', x: .25, y: .5, sign: 'INN' }]);
      expect(server.updatePin.mock.lastCall![2].readers).toBe('{"kind":"ALL"}');
    });

    it('is not saved when others see it by now, until the GM has looked and pressed again', async () => {
      await render();
      await openCard('The bell');
      await press('Edit', one('.popover')!);
      await write('The great bell');
      await changeElsewhere({ pins: [inn, { ...bell, audience: ALL }] }, false);
      await press('Done');
      expect(problem()).toBe('Not saved: who can see this pin has changed.');
      expect(map().pins[1].label).toBe('The bell');

      // No second tap of two any more, but nobody has read that line yet.
      await settle(700);
      click(button('Done'));
      await settle();
      expect(server.updatePin).toHaveBeenCalledTimes(1);
      await press('Done');
      expect(map().pins[1]).toMatchObject({ label: 'The great bell', audience: ALL });
    });

    it('that was deleted elsewhere keeps what was written, and is added again only with “Done”', async () => {
      await render();
      await openCard('The bell');
      await press('Edit', one('.popover')!);
      await write('The great bell');
      await changeElsewhere({ pins: [inn] });
      expect(problem()).toBe('This pin was deleted on another device. “Done” adds it again.');
      expect(server.addPin).not.toHaveBeenCalled();
      await press('Done');
      expect(stored('The great bell')).toMatchObject([{ x: .75, y: .5, sign: 'BELL', audience: GM }]);
    });

    it('is deleted after one question', async () => {
      await render();
      await openCard('The inn');
      await press('Edit', one('.popover')!);
      await press('Delete', one('.popover')!);
      expect(server.deletePin).not.toHaveBeenCalled();
      await press('Keep it');
      await press('Delete', one('.popover')!);
      await press('Delete', one('.popover')!);
      expect(map().pins.map(({ id }) => id)).toEqual(['bell']);
      expect(windowTitle()).toBeUndefined();
    });
  });

  describe('moving', () => {
    const mouse = (type: string, x: number, y: number, on: EventTarget = one('[data-pin="inn"]')!) => pointer(type, x, y, on, 'mouse');
    async function drag(to: [number, number]): Promise<void> {
      mouse('pointerdown', 100, 200);
      mouse('pointermove', to[0], to[1]);
      await settle();
    }

    it('goes by “Move” and a tap, with a way back, and points for nobody', async () => {
      await render();
      await openCard('The inn');
      await press('Move');
      expect(title()).toMatch(/the new spot/);
      await settle(500);
      await tap(300, 300);
      expect(map().pins[0]).toMatchObject({ x: .75, y: .75 });
      expect(notice()).toBe('Moved “The inn”. Undo');
      expect(sendPing).not.toHaveBeenCalled();

      await press('Undo');
      expect(map().pins[0]).toMatchObject({ x: .25, y: .5 });
      expect(notice()).toBe('');
    });

    it('goes by dragging with a mouse, and the click that ends it opens nothing', async () => {
      await render();
      await drag([200, 100]);
      expect(server.updatePin).not.toHaveBeenCalled();
      mouse('pointerup', 200, 100);
      click(one('[data-pin="inn"]')!);
      await settle();
      expect(map().pins[0]).toMatchObject({ x: .5, y: .25 });
      expect(one('.popover')).toBeNull();
    });

    it('doesn’t begin with a hand that trembles, nor with a finger', async () => {
      await render();
      await drag([102, 201]);
      mouse('pointerup', 102, 201);
      const pin = one('[data-pin="inn"]')!;
      pointer('pointerdown', 100, 200, pin, 'touch');
      pointer('pointermove', 200, 100, pin, 'touch');
      pointer('pointerup', 200, 100, pin, 'touch');
      await settle(300);
      expect(server.updatePin).not.toHaveBeenCalled();
      expect(placeOf('inn')).toEqual(['25%', '50%']);
    });

    it('ends with Escape where it began', async () => {
      await render();
      await drag([200, 100]);
      expect(placeOf('inn')).toEqual(['50%', '25%']);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      mouse('pointerup', 200, 100);
      await settle();
      expect(placeOf('inn')).toEqual(['25%', '50%']);
      expect(server.updatePin).not.toHaveBeenCalled();
    });

    it('leaves the pin where it was dropped without a connection, and sends it as soon as there is one', async () => {
      await render();
      server.next.push(0);
      await drag([200, 100]);
      mouse('pointerup', 200, 100);
      await settle();
      expect(placeOf('inn')).toEqual(['50%', '25%']);
      expect(notice()).toBe('Couldn’t save where “The inn” is now. Try again');
      expect(map().pins[0].x).toBe(.25);

      status.set({ role: 'GM', revision: 'r9', hasNews: false });
      await settle();
      expect(map().pins[0]).toMatchObject({ x: .5, y: .25 });
      expect(notice()).toBe('Moved “The inn”. Undo');
    });

    it('is not sent again by itself when others see the pin by now', async () => {
      await render();
      await changeElsewhere({ pins: [{ ...inn, audience: some(7) }, bell] }, false);
      await drag([200, 100]);
      mouse('pointerup', 200, 100);
      await settle();
      expect(notice()).toBe('Not saved: who can see “The inn” has changed. Undo Try again');
      status.set({ role: 'GM', revision: 'r9', hasNews: false });
      await settle(3000);
      expect(map().pins[0].x).toBe(.25);

      await press('Try again');
      expect(map().pins[0]).toMatchObject({ x: .5, audience: some(7) });
    });

    it('is given up with “Undo” after that, without sending anything', async () => {
      await render();
      await changeElsewhere({ pins: [{ ...inn, audience: some(7) }, bell] }, false);
      await drag([200, 100]);
      mouse('pointerup', 200, 100);
      await settle();
      await press('Undo');
      expect(placeOf('inn')).toEqual(['25%', '50%']);
      expect(server.updatePin).toHaveBeenCalledTimes(1);
      expect(notice()).toBe('');
    });
  });

  describe('by keyboard', () => {
    it('is set with the cross, which gets the focus', async () => {
      await render();
      vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector: string) {
        return selector === ':focus-visible' || Element.prototype.matches.call(this, selector);
      });
      button('Add a pin').focus();
      await press('Add a pin');
      const cross = one('app-journal-map-aim button')!;
      expect(document.activeElement).toBe(cross);
      expect(cross.getAttribute('aria-label')).toMatch(/^Set the pin /);
      cross.click();
      await settle();
      expect(windowTitle()).toBe('New pin');
      expect(sendPing).not.toHaveBeenCalled();
    });
  });

  describe('who sees it', () => {
    it('is changed in the card at once, and says what stays closed', async () => {
      await render({ pins: [{ ...bell, link: { id: 'cellar', kind: 'PLACE', title: 'The cellar' } }] });
      await openCard('The bell');
      await press('Who sees', one('.popover')!);
      await press('Everyone', Array.from(document.querySelectorAll('.popover')).at(-1));
      await settle();
      expect(map().pins[0].audience).toEqual(ALL);
      expect(document.body.textContent).toContain('Players can’t open “The cellar” from the map.');
    });

    it('gives the map along to whoever doesn’t have it, without its other pins', async () => {
      await render({ audience: GM });
      await openCard('The bell');
      await press('Who sees', one('.popover')!);
      const window = () => Array.from(document.querySelectorAll('.popover')).at(-1)!;
      expect(window().textContent).toContain('Whoever gets this pin gets the map too, but not its other pins.');
      await press('sam', window());
      await settle();
      expect(map()).toMatchObject({ audience: some(7), pins: [{ id: 'inn', audience: GM }, { id: 'bell', audience: some(7) }] });
    });
  });

  it('are counted before their map is given to everyone to show it', async () => {
    await render({ audience: GM });
    await press('Show “The harbor”');
    expect(one('.popover')!.textContent).toContain('Stays GM only: 1 pin.');
  });

  it('are not to be changed outside the GM screen or as somebody else', async () => {
    await render();
    expect(has('Add a pin')).toBe(true);
    fixture.componentInstance.outside.set('GM Screen');
    await settle();
    expect(has('Add a pin')).toBe(false);
    await openCard('The inn');
    expect(has('Move')).toBe(false);
    expect(has('Edit')).toBe(false);
  });
});
