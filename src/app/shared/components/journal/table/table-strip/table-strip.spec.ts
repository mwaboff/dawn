import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalAudienceState, JournalTableNote } from '../../../../models/journal-api.model';
import { clickOnce, clickTwice } from '../../../../testing/clicks';
import { GM } from '../../../../testing/journal-samples';
import { GameTable } from '../game-table.service';
import { TableStrip } from './table-strip';

describe('TableStrip', () => {
  const shown = signal<JournalTableNote | null>(null);
  const isStopping = signal(false);
  const stopProblem = signal<'failed' | 'notKnown' | null>(null);
  const lastAudiences = signal<readonly JournalAudienceState[]>([]);
  let now: number;
  let fixture: ComponentFixture<TableStrip>;
  let host: HTMLElement;
  const opened = vi.fn();
  const stopped = vi.fn();

  const silas: JournalTableNote = { pageId: 'silas', kind: 'PERSON', title: 'Silas', since: '1' };
  const strip = () => host.querySelector('.strip');
  const stop = () => host.querySelector('.stop')!;

  beforeEach(() => {
    vi.useFakeTimers();
    now = -1e9;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.clearAllMocks();
    shown.set(silas);
    isStopping.set(false);
    stopProblem.set(null);
    TestBed.configureTestingModule({ providers: [{ provide: GameTable, useValue: { shown, isStopping, stopProblem, lastAudiences } }] });
    fixture = TestBed.createComponent(TableStrip);
    fixture.componentRef.setInput('campaignId', 7);
    fixture.componentInstance.opened.subscribe(opened);
    fixture.componentInstance.stopped.subscribe(stopped);
    host = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('leads to the page, and stops', () => {
    clickOnce(host.querySelector('.open')!);
    expect(opened).toHaveBeenCalledWith('silas');

    clickOnce(stop());
    expect(stopped).toHaveBeenCalledOnce();
  });

  it.each(['mouse', 'finger'] as const)('stops once for two taps on “Stop”, with a %s', by => {
    clickTwice(stop(), by);

    expect(stopped).toHaveBeenCalledOnce();
  });

  it('keeps its place for a moment, so that nothing comes under the finger', () => {
    shown.set(null);
    fixture.detectChanges();
    expect(strip()!.classList).toContain('is-leaving');

    vi.advanceTimersByTime(400);
    fixture.detectChanges();
    expect(strip()).toBeNull();
    expect(host.classList).toContain('is-empty');
  });

  it('says beside the tabs that everyone still has the page, after "Stop" there', () => {
    fixture.componentRef.setInput('isLine', true);
    fixture.detectChanges();
    clickOnce(stop());
    shown.set(null);
    fixture.detectChanges();
    expect(strip()!.textContent).toContain('Everyone still has it.');
    expect(strip()!.classList).not.toContain('is-leaving');
    expect(strip()!.querySelector('button')).toBeNull();

    vi.advanceTimersByTime(5000);
    fixture.detectChanges();
    expect(strip()).toBeNull();
  });

  it('doesn’t go on saying so once the GM has changed who sees something', () => {
    fixture.componentRef.setInput('isLine', true);
    fixture.detectChanges();
    clickOnce(stop());
    shown.set(null);
    fixture.detectChanges();
    lastAudiences.set([{ type: 'PAGE', id: 'silas', audience: GM }]);
    fixture.detectChanges();

    expect(host.textContent).not.toContain('Everyone still has it.');
    expect(strip()!.classList).toContain('is-leaving');
  });

  it('says nothing there when the page went without "Stop", as when it was hidden', () => {
    fixture.componentRef.setInput('isLine', true);
    shown.set(null);
    fixture.detectChanges();

    expect(strip()!.classList).toContain('is-leaving');
    expect(strip()!.textContent).not.toContain('Everyone still has it.');
  });

  it('does not stop what has only just taken the place of something else', () => {
    const event = new MouseEvent('click', { bubbles: true, detail: 1 });
    now = event.timeStamp - 200;
    shown.set({ ...silas, pageId: 'inn', since: '2' });
    fixture.detectChanges();
    stop().dispatchEvent(event);

    expect(stopped).not.toHaveBeenCalled();
  });

  it('says that it is not known whether it could stop', () => {
    stopProblem.set('notKnown');
    fixture.detectChanges();

    expect(strip()!.textContent).toContain('No answer');
    expect(host.querySelector('[role=status]')!.textContent).toBe('No answer. It isn’t known whether it is still on the table.');
  });

  it('says that it could not stop', () => {
    stopProblem.set('failed');
    fixture.detectChanges();

    expect(strip()!.textContent).toContain('Couldn’t stop');
    expect(host.querySelector('[role=status]')!.textContent).toBe('Couldn’t stop. It is still on the table.');
  });
});
