import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../../core/services/auth.service';
import { JournalAudience, JournalPoint } from '../../../../models/journal-api.model';
import { JournalService } from '../../../../services/journal.service';
import { atSpecTime } from '../../../../testing/clicks';
import { FakeJournalLive, fakeJournalLive } from '../../../../testing/fake-journal-live';
import { button } from '../../../../testing/journal-screen';
import { JournalLive } from '../../journal-live.service';
import { ReadablePin } from '../map-pin';
import { MapView } from './map-view';

const inn: ReadablePin = { id: 'inn', x: .25, y: .5, label: 'The inn', sign: 'INN', forYou: false, link: { id: 'p1', kind: 'PLACE', title: 'The Long Table', summary: 'Everybody ends up here' } };
const bell: ReadablePin = { id: 'bell', x: .75, y: .5, label: 'The bell', sign: 'BELL', forYou: true };

@Component({
  imports: [MapView],
  template: `
    <app-journal-map-view [campaignId]="7" mapId="harbor" title="The harbor" [picture]="{ id: 'pic', title: '', width: 400, height: 400 }" [pins]="pins()"
      [audience]="audience()" [canPoint]="canPoint()" (openPage)="opened($event)" />
  `,
})
class Host {
  readonly pins = signal<readonly ReadablePin[]>([inn, bell]);
  readonly audience = signal<JournalAudience | undefined>(undefined);
  readonly canPoint = signal(true);
  readonly opened = vi.fn();
}

describe('MapView', () => {
  const sendPing = vi.fn<(campaignId: number, mapId: string, point: JournalPoint) => Observable<void>>();
  let live: FakeJournalLive;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;

  const one = (selector: string) => document.querySelector<HTMLElement>(selector);
  const texts = (selector: string) => Array.from(document.querySelectorAll(selector), element => element.textContent!.trim());
  const area = () => one('app-journal-zoom-area')!;

  function finger(type: string, x: number, y: number, on: Element = area()): void {
    on.dispatchEvent(atSpecTime(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, buttons: 1 }), { pointerId: 1 })));
  }
  /** What a browser makes of a quick touch. */
  function touch(x: number, y: number, on: Element = area()): void {
    for (const type of ['pointerdown', 'pointerup', 'click']) finger(type, x, y, on);
  }
  async function tap(x: number, y: number): Promise<void> {
    touch(x, y);
    await vi.advanceTimersByTimeAsync(300);
    await settle();
  }
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(20);
    fixture.detectChanges();
  }
  async function press(target: string | Element): Promise<void> {
    (typeof target === 'string' ? button(target) : target).dispatchEvent(atSpecTime(new MouseEvent('click', { bubbles: true, cancelable: true })));
    await settle();
  }
  /** With the button of a larger screen. A small one has another of this name. */
  const closer = () => press(one('.step')!);
  async function key(name: string, shiftKey = false): Promise<void> {
    one('app-journal-map-aim button')!.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true }));
    await settle();
  }

  /** On this device, earlier. */
  const havePointed = () => localStorage.setItem('oh-sheet:journal-pointed:3', '["map"]');

  async function render(setUp: (host: Host) => void = () => undefined): Promise<void> {
    fixture = TestBed.createComponent(Host);
    setUp(fixture.componentInstance);
    host = fixture.nativeElement;
    document.body.append(host);
    await settle();
    await vi.advanceTimersByTimeAsync(400);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sendPing.mockReset().mockReturnValue(of(undefined));
    live = fakeJournalLive();
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { user: signal({ id: 3 }) } },
        { provide: JournalService, useValue: { sendPing, pictureUrl: (_: number, id: string, size = '') => `/pictures/${id}${size}` } },
        { provide: JournalLive, useValue: live },
      ],
    });
  });

  afterEach(() => {
    host.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('a tap on a free spot', () => {
    const goodTap = () => tap(200, 100);

    it('only asks the first time, away from the finger, and sends nothing', async () => {
      await render();
      await goodTap();

      expect(texts('.question p')).toEqual(['Everyone with this map sees it. After this, a tap is enough.']);
      expect(sendPing).not.toHaveBeenCalled();
    });

    it('points once the user has pointed on purpose, also the next time they come', async () => {
      await render();
      await goodTap();
      await press('Point here');
      expect(sendPing).toHaveBeenCalledTimes(1);
      const point = sendPing.mock.lastCall![2];
      expect([point.x, point.y].map(at => Number(at.toFixed(3)))).toEqual([.5, .25]);
      expect(one('.question')).toBeNull();
      expect(texts('.name')).toEqual(['You']);

      host.remove();
      fixture.destroy();
      await render();
      await goodTap();
      expect(sendPing).toHaveBeenCalledTimes(2);
    });

    it('still asks after somebody has only pointed at a pin or with the keys', async () => {
      await render();
      await press('The bell');
      await press('Point here');
      one('app-journal-map-aim button')!.click();
      await settle();
      expect(sendPing).toHaveBeenCalledTimes(2);

      await goodTap();
      expect(one('.question')).not.toBeNull();
      expect(sendPing).toHaveBeenCalledTimes(2);
    });

    it('drops the question with another tap, and when the map moves', async () => {
      await render();
      await goodTap();
      await tap(200, 300);
      expect(one('.question')).toBeNull();

      await goodTap();
      expect(one('.question')).not.toBeNull();
      await closer();
      expect(one('.question')).toBeNull();
      expect(sendPing).not.toHaveBeenCalled();
    });

    it('does nothing where the map is seen as somebody else, and neither does the cross or a pin', async () => {
      await render(({ canPoint }) => canPoint.set(false));
      await goodTap();
      expect(one('.question')).toBeNull();

      havePointed();
      await goodTap();
      one('app-journal-map-aim button')!.click();
      await settle();
      expect(sendPing).not.toHaveBeenCalled();

      await press('The inn');
      expect(texts('.popover .btn')).toEqual(['Open “The Long Table”']);
    });

    it('tells a GM that the players don’t have the map', async () => {
      await render(({ audience }) => audience.set({ kind: 'GM' }));
      await goodTap();
      await press('Point here');
      expect(texts('.message')).toEqual(['The players don’t have this map.']);

      await vi.advanceTimersByTimeAsync(6_000);
      await settle();
      expect(texts('.message')).toEqual(['']);
    });
  });

  describe('a pin', () => {
    it('leads to its page', async () => {
      await render();
      await press('The inn');
      expect(one('.popover')!.textContent).toContain('Everybody ends up here');

      await press('Open');
      expect(fixture.componentInstance.opened).toHaveBeenCalledExactlyOnceWith('p1');
    });

    it('leads nowhere, and says nothing about it, if its page isn’t open to this reader', async () => {
      await render();
      await press('The bell');

      expect(texts('.popover .btn')).toEqual(['Point here']);
      expect(texts('.popover p')).toEqual(['Not everyone has this']);
    });

    it('can be pointed at', async () => {
      await render();
      await press('The bell');
      await press('Point here');

      expect(sendPing.mock.lastCall![2].x).toBeCloseTo(.75, 5);
      await vi.advanceTimersByTimeAsync(400);
      await settle();
      expect(one('.popover')).toBeNull();
      expect(texts('app-journal-ping-layer [role=status]')).toEqual(['You point near “The bell”.']);
    });

    it('is the closest one to the finger, where the buttons of two overlap', async () => {
      await render(({ pins }) => pins.set([inn, { ...bell, x: .29 }]));
      const pressed = one('[data-pin="inn"]')!;
      pressed.dispatchEvent(new MouseEvent('click', { clientX: 114, clientY: 200, detail: 1, bubbles: true }));
      await settle();

      expect(texts('.popover__title')).toEqual(['The bell']);
    });

    it('is the next one with each tap, where several are on the same spot', async () => {
      await render(({ pins }) => pins.set([inn, { ...bell, x: inn.x, y: inn.y }]));
      const titles: string[] = [];
      for (let i = 0; i < 3; i++) {
        one('[data-pin="bell"]')!.dispatchEvent(new MouseEvent('click', { clientX: 100, clientY: 200, detail: 1, bubbles: true }));
        await settle();
        titles.push(...texts('.popover__title'));
      }

      expect(titles).toEqual(['The inn', 'The bell', 'The inn']);
    });

    it('is the one whose label was tapped, also where that lies over another', async () => {
      await render();
      one('[data-label="inn"]')!.dispatchEvent(new MouseEvent('click', { clientX: 300, clientY: 200, detail: 1, bubbles: true }));
      await settle();

      expect(texts('.popover__title')).toEqual(['The inn']);
    });

    it('loses its window when the map moves', async () => {
      await render();
      await press('The inn');
      area().dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
      await settle();

      expect(one('.popover')).toBeNull();
    });

    it('goes with its window when it is taken back', async () => {
      await render();
      await press('The inn');
      fixture.componentInstance.pins.set([{ ...inn, link: undefined }, bell]);
      await settle();
      expect(texts('.popover .btn')).toEqual(['Point here']);

      fixture.componentInstance.pins.set([bell]);
      await settle();
      expect(one('.popover')).toBeNull();
      expect(document.body.textContent).not.toContain('The inn');
    });

    it('closes with a tap beside it that points at nothing', async () => {
      havePointed();
      await render();
      await press('The inn');
      await tap(200, 100);

      expect(one('.popover')).toBeNull();
      expect(sendPing).not.toHaveBeenCalled();
      await tap(200, 100);
      expect(sendPing).toHaveBeenCalledTimes(1);
    });

    it('is marked for a GM as long as only they see it', async () => {
      await render(({ pins }) => pins.set([{ ...inn, forYou: undefined, audience: { kind: 'GM' } }, { ...bell, forYou: undefined, audience: { kind: 'ALL' } }]));

      expect(Array.from(document.querySelectorAll('.pin'), pin => pin.getAttribute('aria-label'))).toEqual(['The inn, GM only', 'The bell']);
    });

    it.each<[string, JournalAudience, JournalAudience, string]>([
      ['for a player without the map', { kind: 'SOME', userIds: [8] }, { kind: 'SOME', userIds: [7] }, 'The inn, GM only'],
      ['for a player with the map', { kind: 'SOME', userIds: [7, 8] }, { kind: 'SOME', userIds: [7] }, 'The inn'],
      ['as the hidden map is', { kind: 'GM' }, { kind: 'ALL' }, 'The inn'],
    ])('is marked by who really sees it: %s', async (_, map, audience, name) => {
      await render(host => {
        host.audience.set(map);
        host.pins.set([{ ...inn, forYou: undefined, audience }]);
      });

      expect(document.querySelector('.pin')!.getAttribute('aria-label')).toBe(name);
    });
  });

  describe('the name of a pin', () => {
    const shown = () => Array.from(document.querySelectorAll<HTMLElement>('.label[data-side]'), ({ dataset }) => dataset['label']);
    const widths = () => Array.from(document.querySelectorAll<HTMLElement>('.label'), ({ style }) => style.width);

    it('is there as long as the pin is in sight', async () => {
      await render();
      expect(shown()).toEqual(['inn', 'bell']);

      for (let i = 0; i < 2; i++) await closer();
      expect(shown()).toEqual([]);
      finger('pointerdown', 100, 200);
      finger('pointermove', 200, 200);
      await settle();
      expect(shown()).toEqual(['inn']);
      finger('pointermove', 100, 200);
      await settle();
      expect(shown()).toEqual([]);
    });

    it('stands in a box as wide as its text, also when that changes', async () => {
      const lineOf: Record<string, number> = { 'The inn': 50.2, 'The bell': 60, 'The inn by the old harbor wall': 110.5 };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return DOMRect.fromRect({ width: this.parentElement?.matches('.label') ? lineOf[this.textContent!] : 0 });
      });
      vi.spyOn(window, 'getComputedStyle').mockReturnValue({ paddingLeft: '8px', paddingRight: '8px' } as CSSStyleDeclaration);
      await render();
      expect(widths()).toEqual(['67px', '76px']);

      fixture.componentInstance.pins.set([{ ...inn, label: 'The inn by the old harbor wall' }, bell]);
      await settle();
      expect(widths()).toEqual(['127px', '76px']);
    });
  });

  describe('the second tap of two', () => {
    /** On what lies under the finger after the first. */
    async function secondTap(after: number): Promise<void> {
      await vi.advanceTimersByTimeAsync(after - 20);
      await tap(200, 100);
    }

    it.each([90, 160, 260])('points at nothing when the first has opened the map, %i ms before', async after => {
      havePointed();
      const name = document.createElement('button');
      document.body.append(name);
      const opening = new Promise<void>(resolve => name.addEventListener('click', () => {
        fixture = TestBed.createComponent(Host);
        host = fixture.nativeElement;
        document.body.append(host);
        name.remove();
        resolve();
      }));
      touch(200, 100, name);
      await opening;
      await settle();
      await secondTap(after);
      expect(sendPing).not.toHaveBeenCalled();

      await tap(200, 100);
      expect(sendPing).toHaveBeenCalledTimes(1);
    });

    it('points at nothing when the map took long to open', async () => {
      havePointed();
      fixture = TestBed.createComponent(Host);
      host = fixture.nativeElement;
      document.body.append(host);
      await settle();
      await tap(200, 100);

      expect(sendPing).not.toHaveBeenCalled();
    });

    it.each([80, 160, 250])('points at nothing after "Point here" in the question, %i ms before', async after => {
      await render();
      await tap(200, 300);
      await press('Point here');
      await secondTap(after);

      expect(sendPing).toHaveBeenCalledTimes(1);
      expect(sendPing.mock.lastCall![2].y).toBeCloseTo(.75, 4);
    });

    it.each([80, 160])('points at nothing after the "Close" of a pin, %i ms before', async after => {
      havePointed();
      await render();
      await press('The inn');
      one('.popover__close')!.dispatchEvent(atSpecTime(new MouseEvent('click', { bubbles: true })));
      await settle();
      expect(one('.popover')).toBeNull();
      await secondTap(after);
      expect(sendPing).not.toHaveBeenCalled();

      await tap(200, 100);
      expect(sendPing).toHaveBeenCalledTimes(1);
    });

    it('finds the window of a pin still there after "Point here", and does nothing', async () => {
      await render();
      await press('The inn');
      await press('Point here');
      await vi.advanceTimersByTimeAsync(200);
      await press('Point here');
      expect(sendPing).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(200);
      await settle();
      expect(one('.popover')).toBeNull();
    });

    it('is another tap, where the first was on the map too and elsewhere', async () => {
      havePointed();
      await render();
      touch(200, 100);
      await vi.advanceTimersByTimeAsync(120);
      await tap(200, 300);

      expect(sendPing.mock.calls.map(([, , { y }]) => Number(y.toFixed(3)))).toEqual([.25, .75]);
    });

    it('doesn’t make a tap count that closed a window right before', async () => {
      havePointed();
      await render();
      await press('The inn');
      touch(200, 100);
      await vi.advanceTimersByTimeAsync(120);
      await tap(200, 300);

      expect(sendPing.mock.calls.map(([, , { y }]) => Number(y.toFixed(3)))).toEqual([.75]);
    });
  });

  it('has a list of the pins, which leads to each of them', async () => {
    await render();
    await press('Pins');
    expect(texts('.entry')).toEqual(['The inn', 'The bell']);
    document.querySelectorAll<HTMLElement>('.entry')[1].click();
    await settle();

    expect(texts('.popover__title')).toEqual(['The bell']);
  });

  it('can be looked at and pointed at with the keys', async () => {
    await render();
    one('app-journal-map-aim button')!.focus();
    await key('ArrowRight');
    await key('ArrowDown', true);
    one('app-journal-map-aim button')!.click();
    const point = sendPing.mock.lastCall![2];

    expect(point.x).toBeCloseTo(.6, 4);
    expect(point.y).toBeCloseTo(.515, 4);
    expect(one('.question')).toBeNull();
  });

  it('points once with a key that is held down', async () => {
    await render();
    const press = (repeat: boolean) => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true });
      one('app-journal-map-aim button')!.dispatchEvent(event);
      return !event.defaultPrevented;
    };

    expect([press(false), press(true)]).toEqual([true, false]);
  });

  it('takes the map along when the cross comes to its edge', async () => {
    await render();
    const sheet = () => one('.sheet')!.style.transform;
    one('app-journal-map-aim button')!.focus();
    await key('+');
    const before = sheet();
    for (let i = 0; i < 6; i++) await key('ArrowLeft');

    expect(sheet()).not.toBe(before);
  });

  it('shows the way to somebody who points elsewhere on the map', async () => {
    await render();
    for (let i = 0; i < 3; i++) await closer();
    live.pings.next({ pageId: 'harbor', x: .02, y: .02, name: 'Maren' });
    await settle();
    expect(texts('.hint')).toEqual(['Maren']);
    expect(one('.name')).toBeNull();

    one('.hint')!.click();
    await settle();
    expect(one('.hint')).toBeNull();
    expect(texts('.name')).toEqual(['Maren']);
    await vi.advanceTimersByTimeAsync(3_900);
    await settle();
    expect(texts('.name')).toEqual(['Maren']);
    await vi.advanceTimersByTimeAsync(100);
    await settle();
    expect(one('.name')).toBeNull();
  });

  it('keeps the way to a ping clear of the zoom buttons', async () => {
    await render();
    for (let i = 0; i < 3; i++) await closer();
    live.pings.next({ pageId: 'harbor', x: .98, y: .98, name: 'Maren' });
    live.pings.next({ pageId: 'harbor', x: .98, y: .02, name: 'Bo' });
    await settle();

    expect(Array.from(document.querySelectorAll<HTMLElement>('.hint'), ({ style }) => style.left)).toEqual(['320px', '374px']);
  });

  it('doesn’t show the user the way to where they pointed themselves', async () => {
    havePointed();
    await render();
    await tap(200, 100);
    for (let i = 0; i < 3; i++) await closer();

    expect(one('.name')).toBeNull();
    expect(one('.hint')).toBeNull();
  });

  it.each([[.36, 'Maren points near “The inn”.'], [.4, 'Maren points at the map.']])('says of a ping at %d: %s', async (x, words) => {
    await render(({ pins }) => pins.set([inn]));
    live.pings.next({ pageId: 'harbor', x, y: .5, name: 'Maren' });
    await settle();

    expect(texts('app-journal-ping-layer [role=status]')).toEqual([words]);
  });

  it('lets the names of two be read who point at the same thing', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(60);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(24);
    await render();
    live.pings.next({ pageId: 'harbor', x: .5, y: .5, name: 'Maren' });
    live.pings.next({ pageId: 'harbor', x: .52, y: .5, name: 'GM' });
    await settle();

    expect(Array.from(document.querySelectorAll<HTMLElement>('.name'), ({ style }) => style.top)).toEqual(['156px', '220px']);
  });

  it('shows the small picture until the large one is there, and says when that is missing', async () => {
    await render();
    const sources = () => Array.from(area().querySelectorAll('img'), image => image.getAttribute('src'));
    expect(sources()).toEqual(['/pictures/picsmall', '/pictures/pic']);
    one('.large')!.dispatchEvent(new Event('load'));
    await settle();
    expect(sources()).toEqual(['/pictures/pic']);

    one('.large')!.dispatchEvent(new Event('error'));
    await settle();
    expect(one('.missing')!.textContent).toContain('This picture is missing.');
    await press('Try again');
    expect(sources()).toContain('/pictures/pic');
  });
});
