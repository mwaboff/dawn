import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PreferencesService } from '../../../core/services/preferences.service';
import { FlashOnChange } from './flash-on-change.directive';

@Component({ imports: [FlashOnChange], template: `<b [appFlashOnChange]="value()">{{ value() }}</b>` })
class Host {
  readonly value = signal('2/7');
}

describe('FlashOnChange', () => {
  let fixture: ComponentFixture<Host>;
  const animate = vi.fn();

  const motion = signal<'full' | 'reduced'>('full');

  function show(value: string): void {
    fixture.componentInstance.value.set(value);
    fixture.detectChanges();
  }

  beforeEach(() => {
    animate.mockClear();
    motion.set('full');
    TestBed.configureTestingModule({ providers: [{ provide: PreferencesService, useValue: { effectiveMotion: motion } }] });
    fixture = TestBed.createComponent(Host);
    fixture.nativeElement.querySelector('b').animate = animate;
    fixture.detectChanges();
  });

  it('is quiet for the first value and for the same one', () => {
    show('2/7');

    expect(animate).not.toHaveBeenCalled();
  });

  it('marks a value that changed', () => {
    show('3/7');

    expect(animate).toHaveBeenCalledOnce();
    expect(animate.mock.calls[0][1].easing).toBe('linear');
  });

  it('does not fade for a GM who wants less motion', () => {
    motion.set('reduced');
    show('3/7');

    expect(animate.mock.calls[0][1].easing).toBe('steps(1, end)');
  });
});
