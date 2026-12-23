import { EMPTY, Observable, Subject, defer } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_TIMEOUT_MS, SaveQueue } from './save-queue';

describe('SaveQueue', () => {
  let log: string[];
  let recovery$: Observable<unknown>;
  let queue: SaveQueue;
  let answers: Record<string, Subject<unknown>>;

  beforeEach(() => {
    vi.useFakeTimers();
    log = [];
    answers = {};
    recovery$ = EMPTY;
    queue = new SaveQueue(() => {
      log.push('recover');
      return recovery$;
    });
  });

  afterEach(() => vi.useRealTimers());

  /** Logs when a request is sent and how it ends. It waits for `answers[name]`. */
  function add(kind: 'add' | 'addPress', name: string): void {
    answers[name] = new Subject();
    const request$ = defer(() => {
      log.push(`send ${name}`);
      return answers[name];
    });
    queue[kind](request$).subscribe({
      complete: () => log.push(`saved ${name}`),
      error: () => log.push(`failed ${name}`),
    });
  }

  const change = (name: string) => add('add', name);
  const press = (name: string) => add('addPress', name);

  it('sends the next request when the one before it is done', () => {
    press('a');
    change('b');
    expect(log).toEqual(['send a']);

    answers['a'].complete();

    expect(log).toEqual(['send a', 'saved a', 'send b']);
  });

  it('passes on the answer', () => {
    const heard: unknown[] = [];
    const answer = new Subject<number>();
    queue.addPress(answer).subscribe(value => heard.push(value));

    answer.next(1);

    expect(heard).toEqual([1]);
  });

  it('recovers from a failed press in the way that press asks for', () => {
    const answer = new Subject();
    queue.addPress(answer, () => defer(() => {
      log.push('own recovery');
      return EMPTY;
    })).subscribe({ error: () => log.push('failed') });
    change('b');

    answer.error(new Error('fail'));

    expect(log).toEqual(['failed', 'own recovery', 'send b']);
  });

  it('fails the presses waiting behind a failed one at once, newest first, before it recovers', () => {
    press('a');
    press('b');

    answers['a'].error(new Error('offline'));

    expect(log).toEqual(['send a', 'failed b', 'failed a', 'recover']);
  });

  it.each(['add', 'addPress'] as const)('gives up on a request without an answer, and recovers (%s)', kind => {
    add(kind, 'a');
    change('b');

    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

    expect(log).toEqual(['send a', 'failed a', 'recover', 'send b']);
  });

  it('does not count the time a request waits for its turn', () => {
    press('a');
    press('b');
    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS - 1);
    answers['a'].complete();

    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS - 1);

    expect(log).toEqual(['send a', 'saved a', 'send b']);
  });

  it('still sends other changes after a failed press', () => {
    press('a');
    change('b');

    answers['a'].error(new Error('offline'));

    expect(log).toEqual(['send a', 'failed a', 'recover', 'send b']);
  });

  it('sends a press made after a failure once the recovery is done', () => {
    const recovery = new Subject();
    recovery$ = recovery;
    press('a');
    answers['a'].error(new Error('offline'));
    press('b');
    expect(log).toEqual(['send a', 'failed a', 'recover']);

    recovery.complete();

    expect(log).toEqual(['send a', 'failed a', 'recover', 'send b']);
  });

  it('keeps sending presses after another change fails', () => {
    change('a');
    press('b');

    answers['a'].error(new Error('offline'));

    expect(log).toEqual(['send a', 'failed a', 'send b']);
  });
});
