import { ChangeDetectionStrategy, Component, effect, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResizeObserverStubHandle, installResizeObserverStub } from '../testing/resize-observer.stub';
import { hostWidth } from './host-width.utils';

@Component({ template: '{{ width() }}', changeDetection: ChangeDetectionStrategy.OnPush })
class Host {
  readonly width = hostWidth();
}

describe('hostWidth', () => {
  let observers: ResizeObserverStubHandle;

  beforeEach(() => (observers = installResizeObserverStub()));
  afterEach(() => {
    observers.restore();
    vi.restoreAllMocks();
  });

  it('knows the width at once, and follows it until the component goes', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(640);
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    expect(fixture.componentInstance.width()).toBe(640);

    width.mockReturnValue(900);
    observers.triggerAll();
    fixture.detectChanges();
    expect(fixture.componentInstance.width()).toBe(900);

    width.mockReturnValue(0);
    observers.triggerAll();
    fixture.detectChanges();
    expect(fixture.componentInstance.width(), 'not displayed').toBe(900);

    fixture.destroy();
    expect(observers.instances.every(({ disconnected }) => disconnected)).toBe(true);
  });

  it('leaves out the width of a moment in which the page still has the layout of another window', () => {
    const layout = signal<'wide' | 'upright'>('wide');
    let isTurned = false;
    @Component({ template: '{{ layout() }}', changeDetection: ChangeDetectionStrategy.OnPush })
    class Page {
      readonly layout = layout;
      readonly width = hostWidth();
      readonly seen: number[] = [];
      constructor() {
        effect(() => this.seen.push(this.width()));
      }
    }
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (!isTurned) return 860;
      return this.textContent === 'upright' ? 788 : 500;
    });
    const fixture = TestBed.createComponent(Page);
    fixture.detectChanges();
    isTurned = true;
    layout.set('upright');
    observers.triggerAll();
    fixture.detectChanges();

    expect(fixture.componentInstance.seen).toEqual([0, 860, 788]);
  });
});
