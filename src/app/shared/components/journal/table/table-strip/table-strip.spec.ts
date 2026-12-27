import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalTableNote } from '../../../../models/journal-api.model';
import { clickOnce } from '../../../../testing/clicks';
import { GameTable } from '../game-table.service';
import { TableStrip } from './table-strip';

describe('TableStrip', () => {
  const shown = signal<JournalTableNote | null>(null);
  const isStopping = signal(false);
  const hasStopFailed = signal(false);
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
    hasStopFailed.set(false);
    TestBed.configureTestingModule({ providers: [{ provide: GameTable, useValue: { shown, isStopping, hasStopFailed } }] });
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

  it('keeps its place for a moment, so that nothing comes under the finger', () => {
    shown.set(null);
    fixture.detectChanges();
    expect(strip()!.classList).toContain('is-leaving');

    vi.advanceTimersByTime(400);
    fixture.detectChanges();
    expect(strip()).toBeNull();
    expect(host.classList).toContain('is-empty');
  });

  it('does not stop what has only just taken the place of something else', () => {
    const event = new MouseEvent('click', { bubbles: true, detail: 1 });
    now = event.timeStamp - 200;
    shown.set({ ...silas, pageId: 'inn', since: '2' });
    fixture.detectChanges();
    stop().dispatchEvent(event);

    expect(stopped).not.toHaveBeenCalled();
  });

  it('says that it could not stop', () => {
    hasStopFailed.set(true);
    fixture.detectChanges();

    expect(strip()!.textContent).toContain('Couldn’t stop');
    expect(host.querySelector('[role=status]')!.textContent).toBe('Couldn’t stop. It is still on the table.');
  });
});
