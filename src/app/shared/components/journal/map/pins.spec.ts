import { InteractivityChecker } from '@angular/cdk/a11y';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { delay, of, switchMap, throwError, timer } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { GmJournalPage, GmJournalPin } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { UnsavedChanges } from '../../../services/unsaved-changes.service';
import { atSpecTime } from '../../../testing/clicks';
import { FakeJournalLive, fakeJournalLive } from '../../../testing/fake-journal-live';
import { FakeJournalServer } from '../../../testing/fake-journal-server';
import { ALL, GM, gmJournalPage, some } from '../../../testing/journal-samples';
import { button, hasButton } from '../../../testing/journal-screen';
import { JournalLive } from '../journal-live.service';
import { JOURNAL_START, JournalWay } from '../journal-place';
import { JournalView } from '../journal-view/journal-view';
import { ZoomArea } from '../picture/zoom-area/zoom-area';
import { FearSharing } from '../table/fear-sharing';
import { GameTable } from '../table/game-table.service';
import { PinForm } from './pin-form/pin-form';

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
  let live: FakeJournalLive;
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

  function pointer(type: string, x: number, y: number, on: EventTarget, pointerType: string, held: MouseEventInit = { buttons: 1 }): void {
    on.dispatchEvent(atSpecTime(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, ...held }), { pointerId: 1, pointerType })));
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
  const click = (element: Element) => element.dispatchEvent(atSpecTime(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })));
  /** Long after what was pressed before. */
  async function press(target: string | Element, within?: ParentNode): Promise<void> {
    await settle(1100);
    click(typeof target === 'string' ? button(target, within) : target);
    await settle();
  }
  /** The one on the map. A larger screen has another beside the title. */
  const adder = () => button('Add a pin', one('app-journal-map-view')!);
  async function write(label: string): Promise<void> {
    labelField().value = label;
    labelField().dispatchEvent(new Event('input'));
    await settle();
  }
  async function placeNew(x = 200, y = 100): Promise<void> {
    await press(adder());
    await settle(500);
    await tap(x, y);
  }
  async function openCard(text: string): Promise<void> {
    await press(text, area());
  }
  async function edit(text: string): Promise<void> {
    await openCard(text);
    await press('Edit', one('.popover')!);
  }
  async function findPage(words: string): Promise<void> {
    const finder = one('.popover input[placeholder]') as HTMLInputElement;
    finder.value = words;
    finder.dispatchEvent(new Event('input'));
    await settle();
  }
  /** The window that was opened last. */
  const front = () => Array.from(document.querySelectorAll('.popover')).at(-1)!;
  const isTicked = (text: string) => button(text, front()).getAttribute('aria-pressed') === 'true';
  async function changeElsewhere(change: Partial<GmJournalPage>, isKnown = true): Promise<void> {
    server.pages.set('harbor', { ...map(), ...change });
    if (isKnown) live.hear();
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
    live = fakeJournalLive();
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
        { provide: JournalLive, useValue: live },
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
    it('is there with a tap on the spot, a word and “Save”, for the GM only, and nobody is shown the spot', async () => {
      await render();
      await press(adder());
      expect(title()).toMatch(/ the spot$/);
      await settle(500);
      await tap(200, 100);
      expect(title()).toBe('The harbor');
      expect(windowTitle()).toBe('New pin');
      expect(document.activeElement).toBe(labelField());
      expect(map().pins).toHaveLength(2);

      await write('The tower');
      expect(one('[data-pin="new"]')!.textContent).toContain('The tower');
      await press('Save');
      expect(windowTitle()).toBeUndefined();
      expect(stored('The tower')).toMatchObject([{ x: .5, y: .25, sign: 'STAR', audience: GM }]);
      expect(sendPing).not.toHaveBeenCalled();
    });

    it('takes the first tap at once, and the second of two taps does nothing', async () => {
      await render();
      await press(adder());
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
      await press('Save');
      expect(stored('Corner')).toMatchObject([{ x: .985, y: .015 }]);
    });

    it('leaves nothing behind when it is cancelled, before the tap and after it', async () => {
      await render();
      await press(adder());
      await press('Cancel', one('app-journal-map-view')!);
      expect(title()).toBe('The harbor');
      await press(adder());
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
      await findPage('cell');
      await press('The cellar', one('.popover')!);
      one('.popover input[aria-label="Skull"]')!.click();
      await press('Save');
      expect(map().pins.at(-1)).toMatchObject({ sign: 'SKULL', link: { id: 'cellar' } });
    });

    it('is given to somebody only with “Save”, and then says so', async () => {
      await render();
      await placeNew();
      await write('The tower');
      await press('Who sees this pin');
      await press('Everyone', Array.from(document.querySelectorAll('.popover')).at(-1));
      expect(server.addPin).not.toHaveBeenCalled();
      expect(server.setAudience).not.toHaveBeenCalled();
      await press('Save');
      await settle();
      expect(stored('The tower')).toMatchObject([{ audience: ALL }]);
      expect(server.setAudience).toHaveBeenCalledTimes(1);
      expect(document.body.textContent).toContain('Everyone can see “The tower” now.');
    });

    it('is sent once for two taps on “Save”', async () => {
      await render();
      await placeNew();
      await write('Once');
      server.next.push('slow');
      await settle(1100);
      const done = button('Save');
      click(done);
      await settle(100);
      click(done);
      await settle(1500);
      expect(stored('Once')).toHaveLength(1);
      expect(server.addPin).toHaveBeenCalledTimes(1);
    });

    it('stays open until it is saved, whatever is pressed meanwhile', async () => {
      await render();
      await placeNew();
      await write('Once');
      server.next.push('slow');
      await settle(1100);
      click(button('Save'));
      await settle(100);
      click(button('Cancel', front()));
      await settle(100);
      expect(labelField()?.value).toBe('Once');
      await settle(1500);
      expect(windowTitle()).toBeUndefined();
      expect(stored('Once')).toHaveLength(1);
    });

    it('is looked for first after an answer that was lost, and takes what was written since', async () => {
      await render();
      await placeNew();
      await write('Lost');
      server.next.push('lost');
      await press('Save');
      expect(problem()).toBe('Couldn’t save this pin. Nothing you wrote is lost.');
      expect(labelField().value).toBe('Lost');

      await write('Lost and found');
      await press('Save');
      expect(map().pins).toHaveLength(3);
      expect(stored('Lost and found')).toHaveLength(1);
      expect(windowTitle()).toBeUndefined();
    });

    it('stays as it was written without a connection, and is sent with the next “Save”', async () => {
      await render();
      await placeNew();
      await write('No net');
      server.next.push(0);
      await press('Save');
      expect(windowTitle()).toBe('New pin');
      await press('Save');
      expect(stored('No net')).toHaveLength(1);
    });

    it('is not taken for an older one on the same spot when it is sent again', async () => {
      await render({ pins: [{ ...inn, x: .5, y: .25 }] });
      await placeNew(200, 100);
      await write('Beside the inn');
      server.next.push(0);
      await press('Save');
      await press('Save');
      expect(map().pins).toMatchObject([{ id: 'inn', label: 'The inn', audience: ALL }, { label: 'Beside the inn', audience: GM }]);
    });

    it('is not saved with a tap that comes right after one on something else', async () => {
      await render();
      await placeNew();
      await settle(1100);
      click(one('.popover legend')!);
      await settle(150);
      click(button('Save'));
      await settle();
      expect(server.addPin).not.toHaveBeenCalled();
    });

    it('is not begun right after a tap on the map, which is not its place either', async () => {
      await render();
      await settle(1100);
      touch(200, 100);
      await settle(150);
      click(adder());
      await settle(400);
      expect(windowTitle()).toBeUndefined();
      expect(title()).toBe('The harbor');
    });

    it('stays in sight above the window that covers the map', async () => {
      await render();
      await placeNew(200, 380);
      const bringIntoSight = vi.spyOn(ZoomArea.prototype, 'bringIntoSight');
      const rect = vi.spyOn(one('app-journal-map-view')!, 'getBoundingClientRect').mockReturnValue({ bottom: 400 } as DOMRect);
      fixture.debugElement.query(By.directive(PinForm)).triggerEventHandler('topChanged', 150);
      await settle();
      expect(rect).toHaveBeenCalled();
      expect(bringIntoSight).toHaveBeenCalledWith({ x: .5, y: .95 }, expect.any(Number));
      expect(fixture.debugElement.query(By.directive(ZoomArea)).componentInstance.covered()).toBe(250);
    });

    it('keeps the page it leads to when the tap on that was the first of two, and the focus goes along', async () => {
      await render();
      await placeNew();
      await findPage('cell');
      await press('The cellar', front());
      const unlink = button('Don’t lead to The cellar');
      expect(document.activeElement).toBe(unlink);
      await settle(100);
      click(unlink);
      await settle();
      expect(one('.link__title')!.textContent).toBe('The cellar');

      await press('Don’t lead to The cellar');
      expect(one('.link__title')).toBeNull();
      expect(document.activeElement).toBe(one('.popover input[placeholder]'));
    });

    it('loses only its link when that page is gone', async () => {
      await render();
      await placeNew();
      await findPage('cell');
      await press('The cellar', one('.popover')!);
      server.pages.delete('cellar');
      await press('Save');
      expect(problem()).toBe('“The cellar” was deleted, so the pin can’t lead there.');
      await press('Save');
      expect(map().pins).toHaveLength(3);
    });
  });

  describe('one that is there', () => {
    it('is changed in its window, with the readers that the screen showed', async () => {
      await render();
      await edit('The inn');
      await write('The old inn');
      await press('Save');
      expect(stored('The old inn')).toMatchObject([{ id: 'inn', x: .25, y: .5, sign: 'INN' }]);
      expect(server.updatePin.mock.lastCall![2].readers).toBe('{"kind":"ALL"}');
    });

    it('is not saved when others see it by now, until the GM has looked and pressed again', async () => {
      await render();
      await edit('The bell');
      await write('The great bell');
      await changeElsewhere({ pins: [inn, { ...bell, audience: ALL }] }, false);
      await press('Save');
      expect(problem()).toBe('Not saved: who can see this pin has changed.');
      expect(map().pins[1].label).toBe('The bell');

      // No second tap of two any more, but nobody has read that line yet.
      await settle(700);
      click(button('Save'));
      await settle();
      expect(server.updatePin).toHaveBeenCalledTimes(1);
      await press('Save');
      expect(map().pins[1]).toMatchObject({ label: 'The great bell', audience: ALL });
    });

    it('that was deleted elsewhere keeps what was written, and is added again only with “Save”', async () => {
      await render();
      await edit('The bell');
      await write('The great bell');
      await changeElsewhere({ pins: [inn] });
      expect(problem()).toBe('This pin was deleted on another device. “Save” adds it again.');
      expect(server.addPin).not.toHaveBeenCalled();
      await press('Save');
      expect(stored('The great bell')).toMatchObject([{ x: .75, y: .5, sign: 'BELL', audience: GM }]);
    });

    it('is deleted after one question', async () => {
      await render();
      await edit('The inn');
      await press('Delete', one('.popover')!);
      expect(server.deletePin).not.toHaveBeenCalled();
      await press('Keep it');
      await press('Delete', one('.popover')!);
      await press('Delete', one('.popover')!);
      expect(map().pins.map(({ id }) => id)).toEqual(['bell']);
      expect(windowTitle()).toBeUndefined();
    });
  });

  describe('with something written', () => {
    const escape = async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await settle();
    };
    const question = () => one('#journal-pin-question')?.textContent;

    it('asks before a new one goes, with the focus on “Keep writing”, and a second Escape takes the question away', async () => {
      await render();
      await placeNew();
      labelField().focus();
      await write('Old well');

      await escape();
      expect(question()).toBe('Discard your changes?');
      expect(document.activeElement!.textContent).toBe('Keep writing');
      await escape();
      expect(question()).toBeUndefined();
      expect(labelField().value).toBe('Old well');
      expect(document.activeElement).toBe(labelField());

      await press('Close', front());
      await press('Discard');
      expect(windowTitle()).toBeUndefined();
      expect(one('[data-pin="new"]')).toBeNull();
      expect(server.addPin).not.toHaveBeenCalled();
    });

    it('asks the same for one that is there, but not before anything is changed', async () => {
      await render();
      await edit('The inn');
      await escape();
      expect(windowTitle()).toBeUndefined();

      await edit('The inn');
      labelField().focus();
      await write('The old inn');
      await escape();
      await press('Keep writing');
      expect(labelField().value).toBe('The old inn');
      expect(document.activeElement).toBe(labelField());
      await escape();
      await press('Discard');
      expect(windowTitle()).toBeUndefined();
      expect(stored('The inn')).toHaveLength(1);
    });

    it('stays open with “Discard” while it is being saved', async () => {
      await render();
      await edit('The inn');
      await write('The old inn');
      await escape();
      server.next.push('slow');
      await settle(1100);
      labelField().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await settle(100);
      click(button('Discard'));
      await settle(100);
      expect(labelField()?.value).toBe('The old inn');
      await settle(1500);
      expect(windowTitle()).toBeUndefined();
      expect(stored('The old inn')).toHaveLength(1);
    });

    it('loses nothing with Escape at the question whether to delete it', async () => {
      await render();
      await edit('The inn');
      await write('The old inn');
      await press('Delete', front());
      await escape();

      expect(question()).toBeUndefined();
      expect(labelField().value).toBe('The old inn');
      expect(document.activeElement!.textContent).toBe('Delete');
    });
  });

  describe('deleting', () => {
    it('asks with the focus on the answer, and gives it back', async () => {
      await render();
      await edit('The inn');
      await press('Delete', front());
      const answer = document.activeElement!;
      expect(answer.textContent).toBe('Delete');
      expect(one(`#${answer.getAttribute('aria-describedby')}`)!.textContent).toBe('Delete this pin?');
      await press('Keep it');
      expect(document.activeElement!.textContent).toBe('Delete');
      expect(hasButton('Keep it')).toBe(false);
    });

    it('is done when the pin is gone after an answer that was lost', async () => {
      await render();
      await edit('The inn');
      await press('Delete', front());
      server.next.push('lost');
      await press('Delete', front());
      expect(problem()).toBe('Couldn’t delete this pin.');
      expect(live.checkSoon).toHaveBeenCalled();
      await changeElsewhere({});
      expect(windowTitle()).toBeUndefined();
      expect(server.addPin).not.toHaveBeenCalled();
    });

    it('is done when the server has it no more', async () => {
      await render();
      await edit('The inn');
      await press('Delete', front());
      await changeElsewhere({ pins: [bell] }, false);
      await press('Delete', front());
      expect(windowTitle()).toBeUndefined();
      expect(one('[data-pin="inn"]')).toBeNull();
    });

    it('keeps what was written when the pin goes after “Keep it”', async () => {
      await render();
      await edit('The inn');
      await write('The old inn');
      await press('Delete', front());
      server.next.push(0);
      await press('Delete', front());
      await press('Keep it');
      await changeElsewhere({ pins: [bell] });
      expect(labelField()?.value).toBe('The old inn');
    });

    it('asks nothing any more once somebody else has done it', async () => {
      await render();
      await edit('The inn');
      await press('Delete', front());
      await changeElsewhere({ pins: [bell] });
      expect(hasButton('Keep it')).toBe(false);
      expect(problem()).toBe('This pin was deleted on another device. “Save” adds it again.');
    });
  });

  describe('moving', () => {
    const mouse = (type: string, x: number, y: number, on: EventTarget = one('[data-pin="inn"]')!, held?: MouseEventInit) => pointer(type, x, y, on, 'mouse', held);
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

      await settle(1100);
      click(one('h1')!);
      await settle(150);
      click(button('Undo'));
      await settle();
      expect(map().pins[0]).toMatchObject({ x: .75, y: .75 });

      await press('Undo');
      expect(map().pins[0]).toMatchObject({ x: .25, y: .5 });
      expect(notice()).toBe('');
    });

    it('says so for six seconds, whatever else changes, and the focus goes to the map after “Undo”', async () => {
      const moveTo = async (x: number, y: number) => {
        await openCard('The inn');
        await press('Move');
        await settle(500);
        await tap(x, y);
        expect(notice()).toBe('Moved “The inn”. Undo');
      };
      await render();
      await moveTo(300, 300);
      for (let time = 0; time < 4; time++) {
        await settle(2000);
        await changeElsewhere({});
      }
      expect(notice()).toBe('');

      await moveTo(100, 300);
      button('Undo').focus();
      await press('Undo');
      expect(document.activeElement).toBe(area());
    });

    it('says so anew after another move of the same pin, and “Undo” takes back only that one', async () => {
      const dropAt = async (from: [number, number], to: [number, number]) => {
        mouse('pointerdown', ...from);
        mouse('pointermove', ...to);
        mouse('pointerup', ...to);
        await settle();
      };
      await render();
      await dropAt([100, 200], [200, 200]);
      await settle(4000);
      await dropAt([200, 200], [300, 200]);
      await settle(4000);
      expect(notice()).toBe('Moved “The inn”. Undo');
      await press('Undo');
      expect(map().pins[0]).toMatchObject({ x: .5, y: .5 });
    });

    it('is over with the first of two taps: the second one points for nobody and opens no pin', async () => {
      await render();
      for (const second of [() => touch(300, 300), () => click(one('[data-pin="bell"]')!), () => button('Set the pin').click()]) {
        await openCard('The inn');
        await press('Move');
        const cross = one('app-journal-map-aim button')!;
        await settle(500);
        await tap(300, 300);
        if (second.toString().includes('Set the pin')) cross.click();
        else second();
        await settle(400);
        expect(sendPing).not.toHaveBeenCalled();
        expect(one('.popover')).toBeNull();
      }
      await settle(500);
      await tap(300, 300);
      expect(sendPing).toHaveBeenCalledTimes(1);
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

    describe('while the answer is on its way', () => {
      async function drop(...places: [number, number][]): Promise<void> {
        const updatePin = server.updatePin.getMockImplementation()!;
        server.updatePin.mockImplementation((...args) => updatePin(...args).pipe(delay(6000)));
        for (const [x, y] of places) {
          await drag([x, y]);
          mouse('pointerup', x, y);
          await settle(1100);
        }
      }
      const said = () => one('app-journal-map-view')!.parentElement!.textContent;

      it('leaves the GM free to share the pin', async () => {
        await render({ pins: [{ ...inn, audience: GM }, bell] });
        await drop([200, 100], [100, 300]);
        await openCard('The inn');
        await press('Who sees', front());
        await press('Everyone', front());
        expect(server.setAudience).not.toHaveBeenCalled();
        await settle(12000);
        expect(map().pins[0]).toMatchObject({ x: .5, y: .5, audience: ALL });
      });

      it('leaves the GM free to share the map', async () => {
        await render({ audience: GM, pins: [{ ...inn, audience: ALL }, bell] });
        await drop([200, 100]);
        await press('Who sees “The harbor”');
        await press('Everyone', front());
        expect(server.setAudience).not.toHaveBeenCalled();
        await settle(6000);
        expect(map()).toMatchObject({ audience: ALL, pins: [{ x: .5, y: .25 }, {}] });
      });

      it('says nothing in the window of the map, unless somebody else moves the pin', async () => {
        await render({ audience: GM, pins: [{ ...inn, audience: ALL }, bell] });
        await drop([200, 100]);
        await press('Who sees “The harbor”');
        await settle(6000);
        expect(front().textContent).not.toContain('This page has changed in the meantime.');
        await changeElsewhere({ pins: [inn, bell] });
        expect(front().textContent).toContain('This page has changed in the meantime.');
      });

      it('shares no name that the GM saw only after they chose', async () => {
        await render({ audience: GM, pins: [{ ...inn, audience: ALL }, bell] });
        await drop([200, 100], [100, 300]);
        await press('Who sees “The harbor”');
        await press('Everyone', front());
        await changeElsewhere({ pins: [{ ...map().pins[0], label: 'The spy’s inn' }, bell] });
        await settle(12000);
        expect(map().pins[0]).toMatchObject({ y: .5, label: 'The spy’s inn' });
        expect(map().audience).toEqual(GM);
      });

      it.each([['has failed', 0], ['fails later', 5000]])('shares no pin whose move %s, until it is there', async (_, ms) => {
        await render({ pins: [{ ...inn, audience: GM }, bell] });
        server.updatePin.mockImplementationOnce(() => timer(ms).pipe(switchMap(() => throwError(() => new HttpErrorResponse({ status: 400 })))));
        await drag([200, 100]);
        mouse('pointerup', 200, 100);
        const share = async () => {
          await openCard('The inn');
          await press('Who sees', front());
          await press('Everyone', front());
          await settle(5000);
          await press('Close', front());
        };
        await share();
        expect(server.setAudience).toHaveBeenCalledOnce();
        expect(map().pins[0]).toMatchObject({ x: .25, audience: GM });

        await press('Try again');
        await share();
        expect(map().pins[0]).toMatchObject({ x: .5, audience: ALL });
      });

      it('shares nothing that the GM saw for others than it is for', async () => {
        await render({ audience: GM, pins: [{ ...inn, audience: GM }, bell] });
        const pins = [{ ...map().pins[0], audience: ALL }, bell];
        server.pages.set('harbor', { ...map(), pins });
        await drop([200, 100]);
        await press('Who sees “The harbor”');
        await press('Everyone', front());
        await settle(6000);
        expect(map().audience).toEqual(GM);
        expect(said()).toContain('Not shared: this has changed in the meantime. Check it, then share again.');
      });
    });

    it('goes on where a quick mouse has left the pin before it moved', async () => {
      await render();
      mouse('pointerdown', 100, 200);
      mouse('pointermove', 200, 100, document.body);
      await settle();
      expect(placeOf('inn')).toEqual(['50%', '25%']);
      mouse('pointerup', 200, 100, document.body);
      await settle();
      expect(map().pins[0]).toMatchObject({ x: .5, y: .25 });
    });

    it('is given up when the mouse was let go outside the window, and doesn’t begin with its other button', async () => {
      await render();
      await drag([200, 100]);
      mouse('pointermove', 300, 100, document.body, { buttons: 0 });
      mouse('pointermove', 300, 300, document.body);
      mouse('pointerup', 300, 300, document.body);
      mouse('pointerdown', 100, 200, undefined, { button: 2, buttons: 2 });
      mouse('pointermove', 200, 100, undefined, { buttons: 2 });
      mouse('pointerup', 200, 100);
      await settle();
      expect(placeOf('inn')).toEqual(['25%', '50%']);
      expect(server.updatePin).not.toHaveBeenCalled();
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

      live.hear();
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
      live.hear();
      await settle(700);
      click(button('Try again'));
      await settle(3000);
      expect(map().pins[0].x).toBe(.25);
      click(area());
      await settle(150);
      click(button('Try again'));
      await settle();
      expect(server.updatePin).toHaveBeenCalledTimes(1);

      await press('Try again');
      expect(map().pins[0]).toMatchObject({ x: .5, audience: some(7) });
    });

    it('shows who sees the pin by now, and is given up with “Undo” without sending anything', async () => {
      await render();
      await changeElsewhere({ pins: [{ ...inn, audience: GM }, bell] }, false);
      await drag([200, 100]);
      mouse('pointerup', 200, 100);
      await settle();
      expect(one('[data-pin="inn"]')!.getAttribute('aria-label')).toBe('The inn, GM only');
      await press('Undo');
      expect(placeOf('inn')).toEqual(['25%', '50%']);
      expect(server.updatePin).toHaveBeenCalledTimes(1);
      expect(notice()).toBe('');
    });
  });

  describe('by keyboard', () => {
    it('gives the focus to the map when its window goes', async () => {
      await render();
      await placeNew();
      await write('The tower');
      button('Save').focus();
      await press('Save');
      expect(document.activeElement).toBe(area());
    });

    it('is set with the cross, which gets the focus', async () => {
      await render();
      vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector: string) {
        return selector === ':focus-visible' || Element.prototype.matches.call(this, selector);
      });
      adder().focus();
      await press(adder());
      const cross = one('app-journal-map-aim button')!;
      expect(document.activeElement).toBe(cross);
      expect(cross.getAttribute('aria-label')).toMatch(/^Set the pin /);
      cross.click();
      await settle();
      expect(windowTitle()).toBe('New pin');
      expect(sendPing).not.toHaveBeenCalled();
    });
  });

  describe('who will see a new one', () => {
    it('can be everyone who has the map, which nobody else gets with it', async () => {
      await render({ audience: some(7) });
      await placeNew();
      await write('The tower');
      await press('Who sees this pin');
      await press('Same as the map', front());
      await press('Save');
      await settle();
      expect(map().audience).toEqual(some(7));
      expect(stored('The tower')).toMatchObject([{ audience: ALL }]);
    });

    it('can be somebody without the map, who gets it with the pin', async () => {
      await render({ audience: GM });
      await placeNew();
      await write('The tower');
      await press('Who sees this pin');
      expect(front().textContent).toContain('Whoever gets this pin gets the map too, but not its other pins.');
      await press('sam', front());
      await press('Close', front());
      expect(server.setAudience).not.toHaveBeenCalled();
      await press('Save');
      await settle();
      expect(map()).toMatchObject({ audience: some(7), pins: [{ audience: GM }, { audience: GM }, { label: 'The tower', audience: some(7) }] });
    });

    it('gets only the pin that the GM saw, not what was written on it before the answer', async () => {
      await render();
      await placeNew();
      await write('The tower');
      await press('Who sees this pin');
      await press('Everyone', front());
      const addPin = server.addPin.getMockImplementation()!;
      server.addPin.mockImplementation((...args) => addPin(...args).pipe(delay(8000)));
      await press('Save');
      await changeElsewhere({});
      for (const pageId of ['cellar', 'harbor']) {
        fixture.componentInstance.way.set({ at: { kind: 'page', pageId }, trail: [] });
        await settle(300);
      }
      await edit('The tower');
      await write('The duke hides here');
      await press('Save');
      await settle(5000);

      expect(stored('The tower')).toEqual([]);
      expect(stored('The duke hides here')).toMatchObject([{ audience: GM }]);
      expect(one('app-journal-map-view')!.parentElement!.textContent).toContain('Not shared: this has changed in the meantime. Check it, then share again.');
    });

    it('is everyone or the GM on a map that everyone has, with nothing else to say', async () => {
      await render();
      await placeNew();
      await press('Who sees this pin');
      expect(front().textContent).not.toContain('Same as the map');
      expect(isTicked('GM only')).toBe(true);
      expect(front().querySelector('.notes')).toBeNull();
      await press('Everyone', front());
      await press('Who sees this pin');
      expect(isTicked('Everyone')).toBe(true);
    });
  });

  describe('who sees it', () => {
    it('is said in the card that lies over the map, with the way back, and on the map once that is closed', async () => {
      const said = (within: string) => one(`${within} app-journal-sharing-message`)?.textContent?.trim() ?? '';
      await render();
      await openCard('The bell');
      await press('Who sees', front());
      await press('Everyone', front());
      expect(said('.popover')).toContain('Everyone can see “The bell” now.');
      expect(said('.lines')).toBe('');
      await press('Close', front());
      expect(said('.lines')).toContain('Everyone can see “The bell” now.');
      await press('Undo');
      expect(map().pins[1].audience).toEqual(GM);
    });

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

  it('are not to be changed as somebody else sees them', async () => {
    await render();
    fixture.componentInstance.way.set(JOURNAL_START);
    await press('More');
    click(one('.popover app-journal-player-name')!);
    await settle();
    await press('Maps');
    await press('The harbor');
    await settle(500);
    expect(title()).toBe('The harbor');
    expect(hasButton('Add a pin')).toBe(false);
    await openCard('The inn');
    expect(Array.from(front().querySelectorAll('button'), element => element.textContent!.trim())).not.toContain('Edit');
    expect(front().textContent).not.toContain('Move');
  });

  it('are not to be changed outside the GM screen', async () => {
    await render();
    expect(hasButton('Add a pin')).toBe(true);
    fixture.componentInstance.outside.set('GM Screen');
    await settle();
    expect(hasButton('Add a pin')).toBe(false);
    await openCard('The inn');
    expect(Array.from(front().querySelectorAll('button'), element => element.textContent!.trim())).not.toContain('Edit');
    expect(front().textContent).not.toContain('Move');
  });
});
