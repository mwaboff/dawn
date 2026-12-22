import { EMPTY, Observable, Subject, catchError, concatMap, defer, tap } from 'rxjs';

/**
 * Sends the sheet's requests one at a time, so that they reach the server in the order the player
 * made the changes.
 *
 * A press on a card starts from the values the presses before it left on screen. When one fails, the
 * presses waiting behind it fail as well: sending them would keep a cost whose effect was lost.
 */
export class SaveQueue {
  private readonly turns = new Subject<Observable<unknown>>();
  private readonly pressFailed = new Subject<unknown>();

  /** @param recover runs after a failed press, before the next request goes out. */
  constructor(private readonly recover: () => Observable<unknown>) {
    // Never cut short: what is waiting when the player leaves the sheet still has to be sent. The
    // queue holds nothing but its own subject, so it goes when the sheet does.
    this.turns.pipe(concatMap(turn => turn)).subscribe();
  }

  /** For a change that stands on its own, such as a value the player set. */
  add<T>(request$: Observable<T>): Observable<T> {
    return new Observable(caller => {
      this.turns.next(request$.pipe(tap(caller), catchError(() => EMPTY)));
    });
  }

  /** For a press on a card. */
  addPress<T>(request$: Observable<T>): Observable<T> {
    return new Observable(caller => {
      caller.add(this.pressFailed.subscribe(error => caller.error(error)));
      this.turns.next(defer(() => caller.closed ? EMPTY : request$.pipe(
        tap({ next: value => caller.next(value), complete: () => caller.complete() }),
        catchError((error: unknown) => {
          this.pressFailed.next(error);
          return this.recover();
        }),
      )));
    });
  }
}
