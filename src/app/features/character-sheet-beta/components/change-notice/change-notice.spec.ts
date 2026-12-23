import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TrackChange } from '../../models/card-action.model';
import { ChangeNotice, SHOWN_MS } from './change-notice';

describe('ChangeNotice', () => {
  let fixture: ComponentFixture<ChangeNotice>;
  const lines = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('p')).map(({ textContent }) => textContent);

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(ChangeNotice);
    show([]);
  });
  afterEach(() => vi.useRealTimers());

  function show(changes: TrackChange[]): void {
    fixture.componentRef.setInput('changes', changes);
    fixture.detectChanges();
  }

  function wait(milliseconds: number): void {
    vi.advanceTimersByTime(milliseconds);
    fixture.detectChanges();
  }

  it('says what changed and what is left, one line for each track', () => {
    show([{ did: 'Marked 1 Stress', now: '6 of 6 marked' }, { did: 'Marked 1 HP', now: '4 of 7 marked' }]);

    expect(lines()).toEqual(['Marked 1 Stress. 6 of 6 marked.', 'Marked 1 HP. 4 of 7 marked.']);
  });

  it('is read out by screen readers', () => {
    expect(fixture.nativeElement.getAttribute('role')).toBe('status');
  });

  it('goes away by itself', () => {
    show([{ did: 'Spent 1 Hope', now: '3 left' }]);

    wait(SHOWN_MS);

    expect(lines()).toEqual([]);
  });

  it('shows a second press for its full time', () => {
    show([{ did: 'Spent 1 Hope', now: '3 left' }]);
    wait(SHOWN_MS - 1);
    show([{ did: 'Spent 1 Hope', now: '2 left' }]);

    wait(SHOWN_MS - 1);

    expect(lines()).toEqual(['Spent 1 Hope. 2 left.']);
  });
});
