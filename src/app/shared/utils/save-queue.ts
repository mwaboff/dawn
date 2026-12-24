import { HttpErrorResponse } from '@angular/common/http';
import {
  BehaviorSubject, EMPTY, Observable, Observer, Subject, TimeoutError, catchError, concatMap, defer, finalize, first, switchMap, tap,
  throwError, timeout,
} from 'rxjs';

/** Long enough for a slow connection. A request this small that takes longer is most likely lost. */
export const ANSWER_TIMEOUT_MS = 10_000;

/** True while the app doesn't know who is signed in. Until then no change is sent, in a queue or not, and nothing fails. */
export const areQueuesWaiting = new BehaviorSubject(false);

/**
 * Sends a page's requests one at a time, so that they reach the server in the order the user made the
 * changes. A request is subscribed to when its turn comes, so `defer` can read the values of then.
 *
 * A press on a card starts from the values the presses before it left on screen. When one fails, the
 * presses waiting behind it fail as well: sending them would keep a cost whose effect was lost.
 *
 * A request without an answer counts as failed, or it would hold up every change after it. It may
 * still have been saved, so whatever it was for, the page has to load its data again.
 */
export class SaveQueue {
  private readonly turns = new Subject<Observable<unknown>>();
  private openTurns = 0;
  /** Presses that haven't been saved yet, oldest first. */
  private readonly openPresses = new Set<Pick<Observer<unknown>, 'error'>>();
  /** Who made the latest change to each value given to `addLatest`, until it is saved or given up. */
  private readonly latestCallers = new Map<string, object>();
  private readonly failedCallers = new WeakSet<object>();

  /**
   * @param recover runs after a failed press or a missing answer, before the next request goes out.
   *   It must not fail or wait forever, because the queue waits for it.
   * @param isSameUser tells whether the user this queue belongs to is still the one signed in. If not,
   *   a request isn't sent, but fails as if the server had answered 401. Nothing is recovered then.
   */
  constructor(
    private readonly recover: () => Observable<unknown>,
    private readonly isSameUser: () => boolean = () => true,
  ) {
    // Never cut short: what is waiting when the user leaves the page still has to be sent. The
    // queue holds nothing but its own subject, so it goes when the page does.
    this.turns.pipe(
      tap(() => this.openTurns++),
      concatMap(turn => turn.pipe(finalize(() => this.openTurns--))),
    ).subscribe();
  }

  /** True while anything in this queue is waiting or on its way, a load too. */
  isBusy(): boolean {
    return this.openTurns > 0;
  }

  /** For a change that stands on its own, such as a value the user set. */
  add<T>(request$: Observable<T>): Observable<T> {
    return new Observable(caller => {
      this.turns.next(this.send(request$).pipe(
        tap(caller),
        catchError((error: unknown) => (error instanceof TimeoutError && this.isSameUser() ? this.recover() : EMPTY)),
      ));
    });
  }

  /**
   * For a value that can change again before it is saved. A newer change with the same key replaces
   * one that is still waiting, and takes its turn after everything added before it. A request that
   * has been sent is never cancelled.
   *
   * A replaced change completes without an answer. One that fails only tells its own caller.
   *
   * @param key names the value. The request has to send all of it, as the one it replaces is dropped.
   */
  addLatest<T>(key: string, request$: Observable<T>): Observable<T> {
    return new Observable(caller => {
      const isLatest = () => this.latestCallers.get(key) === caller;
      const markSaved = () => {
        if (isLatest()) this.latestCallers.delete(key);
      };

      this.latestCallers.set(key, caller);
      // Subscribed on its own, so that a caller who leaves early doesn't stop `markSaved`.
      this.add(defer(() => (isLatest() ? request$ : EMPTY))).subscribe({
        next: value => {
          markSaved();
          caller.next(value);
        },
        error: (error: unknown) => {
          this.failedCallers.add(caller);
          caller.error(error);
        },
        complete: () => {
          markSaved();
          caller.complete();
        },
      });
    });
  }

  /**
   * True from a change given to `addLatest` until it is saved or given up, so also after it failed.
   * Inside that change's own answer it is true only if a newer one is waiting.
   *
   * An answer may fill in a value when this is false. That includes a reload, if it goes through this
   * queue too: one sent beside it can bring values from before the last save.
   */
  isUnsaved(key: string): boolean {
    return this.latestCallers.has(key);
  }

  /** True while the latest change to a value is waiting or on its way, so not once it has failed. */
  isSaving(key: string): boolean {
    const caller = this.latestCallers.get(key);
    return caller !== undefined && !this.failedCallers.has(caller);
  }

  /** Drops the change to a value, so that an answer may fill it in. If it still waits, it isn't sent. */
  giveUp(key: string): void {
    this.latestCallers.delete(key);
  }

  /**
   * For a press on a card, a rest or a new session, which all start from the values on screen.
   *
   * @param recover runs instead of the usual one when this request is the one that failed.
   */
  addPress<T>(request$: Observable<T>, recover = this.recover): Observable<T> {
    return new Observable(caller => {
      this.openPresses.add(caller);
      caller.add(() => this.openPresses.delete(caller));
      this.turns.next(defer(() => caller.closed ? EMPTY : this.send(request$).pipe(
        tap({ next: value => caller.next(value), complete: () => caller.complete() }),
        catchError((error: unknown) => {
          // Newest first. Each one takes its own values off the screen, back to those of the press
          // before it, and the oldest can then put back a value the user had set just before.
          [...this.openPresses].reverse().forEach(press => press.error(error));
          return this.isSameUser() ? recover() : EMPTY;
        }),
      )));
    });
  }

  private send<T>(request$: Observable<T>): Observable<T> {
    return areQueuesWaiting.pipe(
      first(isWaiting => !isWaiting),
      switchMap(() => (this.isSameUser() ? request$ : throwError(signedOut)).pipe(timeout({ first: ANSWER_TIMEOUT_MS }))),
    );
  }
}

function signedOut(): HttpErrorResponse {
  return new HttpErrorResponse({ status: 401 });
}
