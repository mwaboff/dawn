import { describe, it, expect, vi } from 'vitest';
import { Subject, defer, of, throwError } from 'rxjs';

import { SubmissionProgress, settleAll, settleInOrder } from './submission-progress.utils';

describe('SubmissionProgress', () => {
  it('replays the result of a call that already succeeded', () => {
    const progress = new SubmissionProgress();
    const call = vi.fn(() => of('saved'));
    const received: string[] = [];

    progress.once('a', call).subscribe(v => received.push(v));
    progress.once('a', call).subscribe(v => received.push(v));

    expect(call).toHaveBeenCalledTimes(1);
    expect(received).toEqual(['saved', 'saved']);
  });

  it('runs a failed call again', () => {
    const progress = new SubmissionProgress();

    progress.once('a', () => throwError(() => new Error('boom'))).subscribe({ error: () => undefined });

    expect(progress.has('a')).toBe(false);
  });
});

describe('settleAll', () => {
  it('completes straight away when there is nothing to do', () => {
    const next = vi.fn();
    settleAll([]).subscribe(next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('returns every result in order', () => {
    const next = vi.fn();
    settleAll([of(1), of(2)]).subscribe(next);
    expect(next).toHaveBeenCalledWith([1, 2]);
  });

  it('waits for the remaining calls before reporting a failure', () => {
    const slow = new Subject<void>();
    const error = vi.fn();
    settleAll([throwError(() => 'boom'), slow]).subscribe({ error });
    expect(error).not.toHaveBeenCalled();

    slow.next();
    slow.complete();

    expect(error).toHaveBeenCalledWith('boom');
  });
});

describe('settleInOrder', () => {
  it('starts each call only after the one before it finishes', () => {
    const first = new Subject<number>();
    const second = vi.fn();
    settleInOrder([first, defer(() => { second(); return of(2); })]).subscribe();
    expect(second).not.toHaveBeenCalled();

    first.next(1);
    first.complete();

    expect(second).toHaveBeenCalledTimes(1);
  });

  it('runs the calls after a failure, then reports it', () => {
    const later = vi.fn();
    const error = vi.fn();
    settleInOrder([throwError(() => 'boom'), defer(() => { later(); return of(2); })]).subscribe({ error });

    expect(later).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith('boom');
  });
});
