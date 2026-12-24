import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UnsavedEdits } from './unsaved-edits';

describe('UnsavedEdits', () => {
  let fixture: ComponentFixture<UnsavedEdits>;
  const host = () => fixture.nativeElement as HTMLElement;
  const press = (text: string) =>
    [...host().querySelectorAll('button')].find(button => button.textContent?.trim() === text)!.click();

  beforeEach(() => {
    fixture = TestBed.createComponent(UnsavedEdits);
    fixture.componentRef.setInput('failed', 'HP, Notes');
    fixture.detectChanges();
  });

  it('shows nothing when nothing failed', () => {
    fixture.componentRef.setInput('failed', '');
    fixture.detectChanges();

    expect(host().textContent?.trim()).toBe('');
  });

  it('names what is not saved, and keeps the focus when the button goes away', () => {
    document.body.appendChild(host());
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    expect(host().querySelector('[role=alert]')?.textContent).toBe('Not saved: HP, Notes');

    press('Try again');
    fixture.componentRef.setInput('failed', '');
    fixture.detectChanges();

    expect(retry).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(host());
    host().remove();
  });

  it.each([['Leave', true], ['Stay', false]])('asks before the player leaves (%s)', (text, answer) => {
    const answered = vi.fn();
    fixture.componentInstance.answered.subscribe(answered);
    expect(host().querySelector('app-confirm-dialog')).toBeNull();
    fixture.componentRef.setInput('isLeaving', true);
    fixture.detectChanges();
    expect(host().querySelector('app-confirm-dialog')?.textContent).toContain('will be lost: HP, Notes.');

    press(text);

    expect(answered).toHaveBeenCalledExactlyOnceWith(answer);
  });
});
