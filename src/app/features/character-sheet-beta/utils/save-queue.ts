import { EMPTY, Observable, Observer, Subject, TimeoutError, catchError, concatMap, defer, tap, timeout } from 'rxjs';

/** Long enough for a slow connection. A request this small that takes longer is most likely lost. */
export const ANSWER_TIMEOUT_MS = 10_000;

/**
 * Sends the sheet's requests one at a time, so that they reach the server in the order the player
 * made the changes.
 *
 * A press on a card starts from the values the presses before it left on screen. When one fails, the
 * presses waiting behind it fail as well: sending them would keep a cost whose effect was lost.
 *
 * A request without an answer counts as failed, or it would hold up every change after it. It may
 * still have been saved, so whatever it was for, the sheet has to be loaded again.
 */
export class SaveQueue {
  private readonly turns = new Subject<Observable<unknown>>();
  /** Presses that haven't been saved yet, oldest first. */
  private readonly openPresses = new Set<Pick<Observer<unknown>, 'error'>>();

  /**
   * @param recover runs after a failed press or a missing answer, before the next request goes out.
   *   It must not fail or wait forever, because the queue waits for it.
   */
  constructor(private readonly recover: () => Observable<unknown>) {
    // Never cut short: what is waiting when the player leaves the sheet still has to be sent. The
    // queue holds nothing but its own subject, so it goes when the sheet does.
    this.turns.pipe(concatMap(turn => turn)).subscribe();
  }

  /** For a change that stands on its own, such as a value the player set. */
  add<T>(request$: Observable<T>): Observable<T> {
    return new Observable(caller => {
      this.turns.next(request$.pipe(
        timeout({ first: ANSWER_TIMEOUT_MS }),
        tap(caller),
        catchError((error: unknown) => (error instanceof TimeoutError ? this.recover() : EMPTY)),
      ));
    });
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
      this.turns.next(defer(() => caller.closed ? EMPTY : request$.pipe(
        timeout({ first: ANSWER_TIMEOUT_MS }),
        tap({ next: value => caller.next(value), complete: () => caller.complete() }),
        catchError((error: unknown) => {
          // Newest first. Each one takes its own values off the screen, back to those of the press
          // before it, and the oldest can then put back a value the player had set just before.
          [...this.openPresses].reverse().forEach(press => press.error(error));
          return recover();
        }),
      )));
    });
  }
}
