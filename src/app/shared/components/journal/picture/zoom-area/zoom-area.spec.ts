import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installResizeObserverStub } from '../../../../testing/resize-observer.stub';
import { ZoomArea } from './zoom-area';

@Component({ imports: [ZoomArea], template: '<app-journal-zoom-area [size]="size()" [fills]="fills()" [tapsAtOnce]="tapsAtOnce()" [covered]="covered()" (tapped)="tapped($event)"><button>Pin</button></app-journal-zoom-area>' })
class Host {
  readonly size = signal({ width: 800, height: 400 });
  readonly fills = signal(false);
  readonly tapsAtOnce = signal(false);
  readonly covered = signal(0);
  readonly tapped = vi.fn();
  readonly area = viewChild.required(ZoomArea);
}

describe('ZoomArea', () => {
  let fixture: ComponentFixture<Host>;
  let element: HTMLElement;
  const zoom = () => fixture.componentInstance.area().zoom();

  /** jsdom has no `PointerEvent`. */
  function finger(type: string, pointerId: number, clientX: number, clientY: number, timeStamp = 0, { on = element, ...more }: MouseEventInit & { on?: Element } = {}): void {
    const event = Object.assign(new MouseEvent(type, { clientX, clientY, bubbles: true, buttons: 1, ...more }), { pointerId });
    Object.defineProperty(event, 'timeStamp', { value: timeStamp });
    on.dispatchEvent(event);
  }
  function tap(at: number, x = 200, y = 200): void {
    finger('pointerdown', 1, x, y, at);
    finger('pointerup', 1, x, y, at);
  }
  const key = (name: string) => element.dispatchEvent(new KeyboardEvent('keydown', { key: name, cancelable: true }));

  beforeEach(async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
    fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    element = fixture.nativeElement.querySelector('app-journal-zoom-area');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('draws all of the picture on a sheet of its shape', () => {
    const sheet = element.querySelector<HTMLElement>('.sheet')!;
    expect([sheet.style.width, sheet.style.height, sheet.style.transform]).toEqual(['400px', '200px', 'translate(0px, 100px)']);
  });

  it('gets closer as two fingers move apart, and follows one', () => {
    finger('pointerdown', 1, 150, 200);
    finger('pointerdown', 2, 250, 200);
    finger('pointermove', 1, 50, 200);
    expect(zoom().scale).toBeCloseTo(1);
    finger('pointerup', 1, 50, 200);
    const { x } = zoom();
    finger('pointermove', 2, 230, 200);
    expect(zoom().x).toBeCloseTo(x - 20);
  });

  it('gets closer with a double tap, and shows all of it with the next', () => {
    tap(1000);
    tap(1150);
    expect(zoom().scale).toBeCloseTo(1.25);
    tap(3000);
    tap(3150);
    expect(zoom().scale).toBeCloseTo(0.5);
  });

  it.each([
    ['two slow taps', () => [tap(1000), tap(1600)]],
    ['two taps in different places', () => [tap(1000), tap(1100, 20, 20)]],
  ])('takes %s for no double tap', (_, act) => {
    act();
    expect(zoom().scale).toBeCloseTo(0.5);
  });

  it('works with the keyboard', () => {
    key('+');
    expect(zoom().scale).toBeCloseTo(0.8);
    const { x } = zoom();
    key('ArrowRight');
    expect(zoom().x).toBeCloseTo(x - 60);
    key('0');
    expect(zoom().scale).toBeCloseTo(0.5);
  });

  it('gets closer with the wheel, without scrolling the page', () => {
    const wheel = new WheelEvent('wheel', { deltaY: -100, cancelable: true });
    element.dispatchEvent(wheel);

    expect(zoom().scale).toBeGreaterThan(0.5);
    expect(wheel.defaultPrevented).toBe(true);
  });

  function drag(pointerId: number, from: number, to: number, at: number): void {
    finger('pointerdown', pointerId, from, 200, at);
    finger('pointermove', pointerId, to, 200, at);
    finger('pointerup', pointerId, to, 200, at);
  }

  it('moves up for what covers its foot, and back when that is gone', () => {
    const before = zoom();
    fixture.componentInstance.covered.set(300);
    fixture.detectChanges();
    fixture.componentInstance.area().bringIntoSight({ x: .5, y: .5 }, 40);
    expect(zoom().y).toBeLessThan(before.y);
    fixture.componentInstance.covered.set(0);
    fixture.detectChanges();
    expect(zoom().y).toBe(before.y);
  });

  describe('a tap', () => {
    const tapped = () => fixture.componentInstance.tapped;

    beforeEach(() => vi.useFakeTimers());

    it('counts with its click where each one counts at once, and a drag doesn’t', () => {
      fixture.componentInstance.tapsAtOnce.set(true);
      fixture.detectChanges();
      tap(1000, 100, 150);
      expect(tapped()).not.toHaveBeenCalled();
      finger('click', 1, 100, 150, 1000);
      expect(tapped()).toHaveBeenCalledExactlyOnceWith({ x: 0.25, y: 0.25, time: 1000 });

      finger('pointerdown', 1, 200, 200, 2000);
      finger('pointermove', 1, 260, 200, 2010);
      finger('pointerup', 1, 260, 200, 2020);
      finger('click', 1, 260, 200, 2020);
      vi.advanceTimersByTime(500);
      expect(tapped()).toHaveBeenCalledTimes(1);
    });

    it('says where on the picture it was, once it is clear that no second one follows', () => {
      tap(1000, 100, 150);
      expect(tapped()).not.toHaveBeenCalled();

      vi.advanceTimersByTime(300);
      expect(tapped()).toHaveBeenCalledExactlyOnceWith({ x: 0.25, y: 0.25, time: 1000 });
    });

    it('counts for itself when the next one is elsewhere', () => {
      tap(1000, 100, 150);
      tap(1100, 300, 250);
      vi.advanceTimersByTime(300);

      expect(tapped().mock.calls).toEqual([[{ x: 0.25, y: 0.25, time: 1000 }], [{ x: 0.75, y: 0.75, time: 1100 }]]);
    });

    /** Real time passes too, so that what waits can run out. */
    function touch(downAt: number, upAt: number, x = 200, y = 200): void {
      vi.advanceTimersByTime(downAt - now);
      finger('pointerdown', 1, x, y, downAt);
      vi.advanceTimersByTime(upAt - downAt);
      finger('pointerup', 1, x, y, upAt);
      now = upAt;
    }
    let now: number;
    beforeEach(() => (now = 0));

    it.each([[60, 240], [90, 240], [60, 280], [120, 250]])('is not a double tap of %i ms down and %i ms up, which gets closer', (down, up) => {
      touch(0, down);
      touch(down + up, 2 * down + up);
      vi.advanceTimersByTime(1000);

      expect(tapped()).not.toHaveBeenCalled();
      expect(zoom().scale).toBeCloseTo(1.25);
    });

    it('counts for itself when the next one takes longer to come', () => {
      touch(0, 60);
      touch(400, 460);
      vi.advanceTimersByTime(1000);

      expect(tapped()).toHaveBeenCalledTimes(2);
      expect(zoom().scale).toBeCloseTo(.5);
    });

    it('is known by the time of the fingers, also when a busy phone runs late', () => {
      finger('pointerdown', 1, 200, 200, 0);
      finger('pointerup', 1, 200, 200, 60);
      finger('pointerdown', 1, 200, 200, 460);
      expect(tapped()).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['a drag from the same spot', () => finger('pointermove', 1, 200, 260, 250)],
      ['a drag from elsewhere', () => finger('pointermove', 1, 320, 260, 250), 300],
      ['a pinch', () => finger('pointerdown', 2, 300, 200, 210)],
      ['a touch that the system takes away', () => finger('pointercancel', 1, 200, 200, 250)],
      ['a mouse button let go outside', () => finger('pointermove', 1, 200, 200, 250, { buttons: 0 })],
    ] as [string, () => void, number?][])('is not what %s begins with', (_, next, x = 200) => {
      touch(0, 60);
      finger('pointerdown', 1, x, 200, 200);
      next();
      vi.advanceTimersByTime(1000);
      finger('pointerup', 1, x, 200, 400);
      finger('pointerup', 2, 300, 200, 400);
      vi.advanceTimersByTime(1000);
      expect(tapped()).not.toHaveBeenCalled();

      // Nor later, when the next finger comes.
      finger('pointerdown', 1, 200, 200, 5000);
      finger('pointerup', 1, 200, 200, 5060);
      vi.advanceTimersByTime(1000);
      expect(tapped().mock.calls.map(([{ time }]) => time)).toEqual([5000]);
    });

    it('is not the third of three quick ones', () => {
      touch(0, 60);
      touch(160, 220);
      touch(320, 380);
      vi.advanceTimersByTime(1000);

      expect(tapped()).not.toHaveBeenCalled();
      expect(zoom().scale).toBeCloseTo(1.25);
    });

    it.each([
      ['a double tap', () => [tap(1000), tap(1100)]],
      ['a tap that a rest or a button follows', () => {
        tap(1000);
        finger('pointerdown', 1, 200, 200, 1100);
        finger('pointerup', 1, 200, 200, 1700);
        tap(3000);
        const on = element.querySelector('button')!;
        finger('pointerdown', 1, 210, 200, 3100, { on });
        finger('pointerup', 1, 210, 200, 3150, { on });
      }],
      ['a drag', () => drag(1, 200, 220, 1000)],
      ['a drag that ends where it began', () => {
        finger('pointerdown', 1, 200, 200);
        finger('pointermove', 1, 240, 200);
        finger('pointermove', 1, 200, 200);
        finger('pointerup', 1, 200, 200);
      }],
      ['two fingers', () => {
        finger('pointerdown', 1, 150, 200);
        finger('pointerdown', 2, 250, 200);
        finger('pointerup', 1, 150, 200);
        finger('pointerup', 2, 250, 200);
      }],
      ['a finger that rests', () => {
        finger('pointerdown', 1, 200, 200, 1000);
        finger('pointerup', 1, 200, 200, 1600);
      }],
      ['a tap beside the picture', () => tap(1000, 200, 20)],
      ['the right mouse button', () => {
        finger('pointerdown', 1, 200, 200, 0, { button: 2 });
        finger('pointerup', 1, 200, 200, 0, { button: 2 });
      }],
      ['a tap on a button', () => {
        const on = element.querySelector('button')!;
        finger('pointerdown', 1, 200, 200, 0, { on });
        finger('pointerup', 1, 200, 200, 0, { on });
      }],
    ])('is not %s', (_, act) => {
      act();
      vi.advanceTimersByTime(1000);

      expect(tapped()).not.toHaveBeenCalled();
    });

    it('is not said any more when the picture has gone', () => {
      tap(1000);
      fixture.destroy();
      vi.advanceTimersByTime(1000);

      expect(tapped()).not.toHaveBeenCalled();
    });
  });

  it('takes two quick drags or pinches for no double tap', () => {
    drag(1, 200, 220, 1000);
    drag(1, 200, 220, 1100);
    for (const at of [2000, 2100]) {
      finger('pointerdown', 1, 200, 200, at);
      finger('pointerdown', 2, 200, 200, at);
      finger('pointerup', 1, 200, 200, at);
      finger('pointerup', 2, 200, 200, at);
    }

    expect(zoom().scale).toBeCloseTo(0.5);
  });

  it('goes round with one button: closer, closer, all of it', () => {
    const { fills, area } = fixture.componentInstance;
    fills.set(true);
    fixture.detectChanges();
    const seen = [zoom().scale];
    for (let i = 0; i < 4; i++) {
      area().zoomRound();
      seen.push(zoom().scale);
    }

    expect(seen.map(scale => Number(scale.toFixed(2)))).toEqual([1, 1.8, 2, .5, 1]);
  });

  it('brings a spot to the middle, or only as far as needed', () => {
    const area = fixture.componentInstance.area();
    area.zoom.set({ scale: 2, x: 0, y: 0 });
    area.bringIntoSight({ x: .5, y: .5 });
    expect(zoom()).toEqual({ scale: 2, x: -600, y: -200 });

    area.bringIntoSight({ x: .5, y: .5 }, 50);
    expect(zoom()).toEqual({ scale: 2, x: -600, y: -200 });
    area.bringIntoSight({ x: .35, y: .5 }, 50);
    expect(zoom().x).toBeCloseTo(-510);
  });

  it.each([
    ['is taken away by the system', () => finger('pointercancel', 1, 150, 200)],
    ['let go outside', () => finger('pointermove', 1, 150, 200, 0, { buttons: 0 })],
  ])('forgets a finger that %s', (_, end) => {
    finger('pointerdown', 1, 150, 200);
    end();
    finger('pointerdown', 2, 250, 200);
    finger('pointermove', 2, 350, 200);

    expect(zoom().scale).toBeCloseTo(0.5);
  });

  describe('when its box or its picture changes', () => {
    let observers: ReturnType<typeof installResizeObserverStub>;
    let resize: (width: number) => void;

    beforeEach(async () => {
      observers = installResizeObserverStub();
      fixture = TestBed.createComponent(Host);
      await fixture.whenStable();
      resize = width => {
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
        observers.triggerAll();
      };
    });
    afterEach(() => observers.restore());

    it('shows all of it anew as long as nobody has looked closer', () => {
      expect(zoom().scale).toBeCloseTo(.5);
      resize(200);
      expect(zoom().scale).toBeCloseTo(.25);
    });

    it('stays where the user looks', () => {
      fixture.componentInstance.area().zoom.set({ scale: 2, x: -500, y: -100 });
      resize(300);
      expect(zoom()).toEqual({ scale: 2, x: -550, y: -100 });

      fixture.componentInstance.size.set({ width: 800, height: 400 });
      expect(zoom()).toEqual({ scale: 2, x: -550, y: -100 });
    });

    it('begins anew with another picture', () => {
      fixture.componentInstance.area().zoom.set({ scale: 2, x: -500, y: -100 });
      fixture.componentInstance.size.set({ width: 1600, height: 800 });
      fixture.detectChanges();

      expect(zoom().scale).toBeCloseTo(.25);
    });
  });

  it('holds on to the pointer only once it moves, so that a click reaches what lies on the picture', () => {
    const capture = vi.fn();
    element.setPointerCapture = capture;
    finger('pointerdown', 1, 200, 200);
    finger('pointermove', 1, 206, 200);
    expect(capture).not.toHaveBeenCalled();

    finger('pointermove', 1, 220, 200);
    expect(capture).toHaveBeenCalledWith(1);
  });
});
