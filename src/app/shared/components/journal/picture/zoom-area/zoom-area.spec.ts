import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ZoomArea } from './zoom-area';

@Component({ imports: [ZoomArea], template: '<app-journal-zoom-area [size]="{ width: 800, height: 400 }"><i></i></app-journal-zoom-area>' })
class Host {
  readonly area = viewChild.required(ZoomArea);
}

describe('ZoomArea', () => {
  let fixture: ComponentFixture<Host>;
  let element: HTMLElement;
  const zoom = () => fixture.componentInstance.area().zoom();

  /** jsdom has no `PointerEvent`. */
  function finger(type: string, pointerId: number, clientX: number, clientY: number, timeStamp = 0): void {
    const event = Object.assign(new MouseEvent(type, { clientX, clientY, bubbles: true }), { pointerId });
    Object.defineProperty(event, 'timeStamp', { value: timeStamp });
    element.dispatchEvent(event);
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

  afterEach(() => vi.restoreAllMocks());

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
});
