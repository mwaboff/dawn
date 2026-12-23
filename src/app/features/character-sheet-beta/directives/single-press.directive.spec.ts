import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SinglePress } from './single-press.directive';

@Component({
  imports: [SinglePress],
  template: '<div appSinglePress><button type="button" (click)="presses = presses + 1">Confirm</button></div>',
})
class Host {
  presses = 0;
}

describe('SinglePress', () => {
  let fixture: ComponentFixture<Host>;

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  const button = () => fixture.nativeElement.querySelector('button') as HTMLButtonElement;
  const click = (detail: number) =>
    button().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));
  const pressEnter = (repeat: boolean) => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true });
    button().dispatchEvent(event);
    return event;
  };

  it('ignores the second half of a double press', () => {
    click(2);

    expect(fixture.componentInstance.presses).toBe(0);
  });

  it('accepts a press made after a moment', () => {
    vi.advanceTimersByTime(401);

    click(1);

    expect(fixture.componentInstance.presses).toBe(1);
  });

  it('accepts a press made with the keyboard at once', () => {
    click(0);

    expect(fixture.componentInstance.presses).toBe(1);
  });

  it('ignores a held Enter', () => {
    expect(pressEnter(true).defaultPrevented).toBe(true);
  });

  it('accepts the first press of Enter', () => {
    expect(pressEnter(false).defaultPrevented).toBe(false);
  });
});
