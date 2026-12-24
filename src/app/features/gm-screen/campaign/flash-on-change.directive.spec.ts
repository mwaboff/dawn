import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FlashOnChange } from './flash-on-change.directive';

@Component({ imports: [FlashOnChange], template: `<b [appFlashOnChange]="value()">{{ value() }}</b>` })
class Host {
  readonly value = signal('2/7');
}

describe('FlashOnChange', () => {
  let fixture: ComponentFixture<Host>;
  const animate = vi.fn();

  const setReducedMotion = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }));
  function show(value: string): void {
    fixture.componentInstance.value.set(value);
    fixture.detectChanges();
  }

  beforeEach(() => {
    animate.mockClear();
    setReducedMotion(false);
    fixture = TestBed.createComponent(Host);
    fixture.nativeElement.querySelector('b').animate = animate;
    fixture.detectChanges();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('is quiet for the first value and for the same one', () => {
    show('2/7');

    expect(animate).not.toHaveBeenCalled();
  });

  it('marks a value that changed', () => {
    show('3/7');

    expect(animate).toHaveBeenCalledOnce();
  });

  it('does not fade for a GM who wants less motion', () => {
    setReducedMotion(true);
    show('3/7');

    expect(animate.mock.calls[0][1].easing).toBe('steps(1, end)');
  });
});
