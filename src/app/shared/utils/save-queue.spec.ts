import { EMPTY, NEVER, Observable, Subject, defer, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_TIMEOUT_MS, SaveQueue } from './save-queue';

describe('SaveQueue', () => {
  let log: string[];
  let recovery$: Observable<unknown>;
  let queue: SaveQueue;
  let answers: Record<string, Subject<unknown>>;
  let isSameUser: boolean;

  beforeEach(() => {
    vi.useFakeTimers();
    log = [];
    answers = {};
    recovery$ = EMPTY;
    queue = new SaveQueue(() => {
      log.push('recover');
      return recovery$;
    }, () => isSameUser);
    isSameUser = true;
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

  /** Logs like `add`. The first word of the name is the key. */
  function set(name: string): void {
    answers[name] = new Subject();
    const request$ = defer(() => {
      log.push(`send ${name}`);
      return answers[name];
    });
    queue.addLatest(name.split(' ')[0], request$).subscribe({
      next: () => log.push(`answer ${name}`),
      error: () => log.push(`failed ${name}`),
    });
  }

  it('sends nothing any more when its user is gone, neither what waits nor what comes later', () => {
    change('a');
    change('b');
    isSameUser = false;
    change('c');

    answers['a'].complete();

    expect(log).toEqual(['send a', 'saved a', 'failed b', 'failed c']);
  });

  it('sends and recovers nothing for presses either', () => {
    press('a');
    press('b');
    isSameUser = false;
    answers['a'].complete();

    press('c');

    expect(log).toEqual(['send a', 'saved a', 'failed b', 'failed c']);
  });

  it('sends a change that waits when its user has signed in again', () => {
    change('a');
    set('b 1');
    isSameUser = false;
    isSameUser = true;

    answers['a'].complete();

    expect(log).toEqual(['send a', 'saved a', 'send b 1']);
  });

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

  describe('addLatest', () => {
    function answer(name: string): void {
      answers[name].next(name);
      answers[name].complete();
    }

    it('sends one request with the latest value for several waiting changes', () => {
      ['hp 1', 'hp 2', 'hp 3', 'hp 4'].forEach(set);

      answer('hp 1');
      answer('hp 4');

      expect(log).toEqual(['send hp 1', 'answer hp 1', 'send hp 4', 'answer hp 4']);
    });

    it('lets a request that was already sent finish', () => {
      set('hp 1');
      set('hp 2');

      expect(answers['hp 1'].observed).toBe(true);
    });

    it('completes a replaced change without an answer', () => {
      const heard: string[] = [];
      press('a');
      queue.addLatest('hp', of(1)).subscribe({
        next: () => heard.push('answer'),
        complete: () => heard.push('complete'),
      });
      set('hp 2');

      answer('a');

      expect(heard).toEqual(['complete']);
    });

    it('sends different values in the order of their latest change', () => {
      press('a');
      set('hp 1');
      set('stress 1');
      change('b');
      set('hp 2');

      ['a', 'stress 1', 'b', 'hp 2'].forEach(answer);

      expect(log.filter(line => line.startsWith('send'))).toEqual(['send a', 'send stress 1', 'send b', 'send hp 2']);
    });

    it('tells the caller about a failure, and still sends the rest', () => {
      set('hp 1');
      set('stress 1');

      answers['hp 1'].error(new Error('offline'));

      expect(log).toEqual(['send hp 1', 'failed hp 1', 'send stress 1']);
    });

    it('still sends the waiting change when an older one to the same value fails', () => {
      set('hp 1');
      set('hp 2');

      answers['hp 1'].error(new Error('offline'));

      expect(log).toEqual(['send hp 1', 'failed hp 1', 'send hp 2']);
    });

    it('gives up on a request without an answer, and recovers', () => {
      set('hp 1');
      set('stress 1');

      vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

      expect(log).toEqual(['send hp 1', 'failed hp 1', 'recover', 'send stress 1']);
    });

    it('still sends a waiting change after its caller has gone', () => {
      press('a');
      const request$ = defer(() => {
        log.push('send hp');
        return EMPTY;
      });
      queue.addLatest('hp', request$).subscribe().unsubscribe();

      answers['a'].complete();

      expect(log).toEqual(['send a', 'saved a', 'send hp']);
    });
  });

  describe('giveUp', () => {
    it('does not send a change that is still waiting', () => {
      press('a');
      set('hp 1');

      queue.giveUp('hp');
      answers['a'].complete();

      expect(log).toEqual(['send a', 'saved a']);
    });

    it('lets a new change to the value go out', () => {
      press('a');
      set('hp 1');
      queue.giveUp('hp');
      set('hp 2');

      answers['a'].complete();

      expect(log).toEqual(['send a', 'saved a', 'send hp 2']);
    });
  });

  describe('isUnsaved', () => {
    let answer: Subject<number>;

    beforeEach(() => {
      answer = new Subject();
    });

    it('is false for a value that was never changed', () => {
      queue.addLatest('hp', answer).subscribe();

      expect(queue.isUnsaved('stress')).toBe(false);
    });

    it('is true while a change waits for its turn', () => {
      press('a');
      queue.addLatest('hp', answer).subscribe();

      expect(queue.isUnsaved('hp')).toBe(true);
    });

    it('is true while a sent change has no answer', () => {
      queue.addLatest('hp', answer).subscribe();

      expect(queue.isUnsaved('hp')).toBe(true);
    });

    it('is false inside the answer when nothing newer waits', () => {
      const heard: boolean[] = [];
      queue.addLatest('hp', answer).subscribe(() => heard.push(queue.isUnsaved('hp')));

      answer.next(1);

      expect(heard).toEqual([false]);
    });

    it('is true inside the answer when a newer change waits', () => {
      const heard: boolean[] = [];
      queue.addLatest('hp', answer).subscribe(() => heard.push(queue.isUnsaved('hp')));
      queue.addLatest('hp', NEVER).subscribe();

      answer.next(1);

      expect(heard).toEqual([true]);
    });

    describe('after a failure', () => {
      beforeEach(() => {
        queue.addLatest('hp', answer).subscribe({ error: () => undefined });
        answer.error(new Error('offline'));
      });

      it('is still true when another value gets its answer', () => {
        const heard: boolean[] = [];
        queue.addLatest('stress', of(1)).subscribe(() => heard.push(queue.isUnsaved('hp')));

        expect(heard).toEqual([true]);
      });

      it('is false inside the answer to a retry', () => {
        const heard: boolean[] = [];
        queue.addLatest('hp', of(1)).subscribe(() => heard.push(queue.isUnsaved('hp')));

        expect(heard).toEqual([false]);
      });

      it('is true until a newer change is saved', () => {
        const newer = new Subject<number>();
        queue.addLatest('hp', newer).subscribe();
        expect(queue.isUnsaved('hp')).toBe(true);

        newer.next(2);

        expect(queue.isUnsaved('hp')).toBe(false);
      });

      it('is false once the change is given up', () => {
        queue.giveUp('hp');

        expect(queue.isUnsaved('hp')).toBe(false);
      });
    });

    it('is still true after a request without an answer', () => {
      queue.addLatest('hp', answer).subscribe({ error: () => undefined });

      vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

      expect(queue.isUnsaved('hp')).toBe(true);
    });

    it('is false after the answer when the caller has gone', () => {
      queue.addLatest('hp', answer).subscribe().unsubscribe();

      answer.next(1);

      expect(queue.isUnsaved('hp')).toBe(false);
    });
  });

  describe('what is still going on', () => {
    it('is saving a value until its latest change has an answer', () => {
      set('hp 1');
      set('hp 2');
      answers['hp 1'].error('no');
      expect(queue.isSaving('hp')).toBe(true);

      answers['hp 2'].next('saved');
      expect(queue.isSaving('hp')).toBe(false);
    });

    it('is not saving a value whose latest change failed, until it is tried again', () => {
      set('hp 1');
      answers['hp 1'].error('no');
      expect(queue.isSaving('hp')).toBe(false);

      set('hp 2');
      expect(queue.isSaving('hp')).toBe(true);
    });

    it('is busy until the last request is done, also when one fails', () => {
      expect(queue.isBusy()).toBe(false);
      change('a');
      change('b');

      answers['a'].error('no');
      expect(queue.isBusy()).toBe(true);

      answers['b'].complete();
      expect(queue.isBusy()).toBe(false);
    });
  });
});
