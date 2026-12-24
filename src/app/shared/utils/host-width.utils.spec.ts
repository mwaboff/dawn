import { ChangeDetectionStrategy, Component } from '@angular/core';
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
    expect(fixture.componentInstance.width()).toBe(900);

    width.mockReturnValue(0);
    observers.triggerAll();
    expect(fixture.componentInstance.width(), 'not displayed').toBe(900);

    fixture.destroy();
    expect(observers.instances.every(({ disconnected }) => disconnected)).toBe(true);
  });
});
