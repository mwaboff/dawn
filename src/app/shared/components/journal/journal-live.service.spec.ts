import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalStatus } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { JournalLive } from './journal-live.service';

describe('JournalLive', () => {
  let checks: Subject<JournalStatus>[];
  let live: JournalLive;
  const getStatus = vi.fn();

  const answer = (revision: string) => checks.at(-1)!.next({ role: 'PLAYER', revision, hasNews: false });
  const fail = (status: number) => checks.at(-1)!.error(new HttpErrorResponse({ status }));

  function setHidden(isHidden: boolean): void {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(isHidden);
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    checks = [];
    getStatus.mockReset().mockImplementation(() => {
      checks.push(new Subject());
      return checks.at(-1);
    });
    TestBed.configureTestingModule({ providers: [JournalLive, { provide: JournalService, useValue: { getStatus } }] });
    live = TestBed.inject(JournalLive);
    live.start(7);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('asks at once, and again 10 seconds after each answer', () => {
    expect(getStatus).toHaveBeenCalledExactlyOnceWith(7);
    vi.advanceTimersByTime(5_000);
    answer('r1');
    expect(live.revision()).toBe('r1');

    vi.advanceTimersByTime(9_999);
    expect(checks).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(checks).toHaveLength(2);
  });

  it('goes on trying when there is no answer, and says so', () => {
    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
    expect(live.connection()).toBe('failing');

    vi.advanceTimersByTime(10_000);
    answer('r1');
    expect(live.connection()).toBe('live');
  });

  it('asks only once at a time', () => {
    setHidden(true);
    setHidden(false);

    expect(checks).toHaveLength(1);
  });

  it('keeps the last status while it fails', () => {
    answer('r1');
    vi.advanceTimersByTime(10_000);
    fail(500);

    expect(live.revision()).toBe('r1');
  });

  it.each([[401, 'signedOut'], [404, 'gone']])('stops after %i', (status, connection) => {
    fail(status);

    expect(live.connection()).toBe(connection);
    vi.advanceTimersByTime(60_000);
    expect(checks).toHaveLength(1);
  });

  it('rests while nobody is looking and asks as soon as they are back', () => {
    answer('r1');
    setHidden(true);
    vi.advanceTimersByTime(60_000);
    expect(checks).toHaveLength(1);

    setHidden(false);
    expect(checks).toHaveLength(2);
  });

  it('asks again on return after signing out, but not once the Journal is gone', () => {
    fail(401);
    setHidden(true);
    setHidden(false);
    expect(checks).toHaveLength(2);

    fail(404);
    setHidden(true);
    setHidden(false);
    expect(checks).toHaveLength(2);
  });
});
