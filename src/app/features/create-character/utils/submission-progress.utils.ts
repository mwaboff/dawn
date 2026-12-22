import { Observable, catchError, concat, forkJoin, map, of, tap, toArray } from 'rxjs';

/**
 * Remembers which calls of a multi-request submission have succeeded, so a retry after a partial
 * failure repeats only the ones that did not.
 */
export class SubmissionProgress {
  private readonly results = new Map<string, unknown>();

  has(key: string): boolean {
    return this.results.has(key);
  }

  /** Runs `call` unless it already succeeded under `key`, in which case its result is replayed. */
  once<T>(key: string, call: () => Observable<T>): Observable<T> {
    if (this.results.has(key)) return of(this.results.get(key) as T);
    return call().pipe(tap(result => this.results.set(key, result)));
  }
}

type Outcome<T> = { ok: true; value: T } | { ok: false; error: unknown };

function outcomeOf<T>(call: Observable<T>): Observable<Outcome<T>> {
  return call.pipe(
    map((value): Outcome<T> => ({ ok: true, value })),
    catchError((error: unknown) => of<Outcome<T>>({ ok: false, error })),
  );
}

function valuesOrFirstError<T>(outcomes: Outcome<T>[]): T[] {
  return outcomes.map(outcome => {
    if (!outcome.ok) throw outcome.error;
    return outcome.value;
  });
}

/**
 * Runs calls in parallel and lets every one finish before reporting the first error. A plain
 * `forkJoin` cancels the others on the first error, which loses track of whether the server had
 * already acted on them.
 */
export function settleAll<T>(calls: Observable<T>[]): Observable<T[]> {
  if (calls.length === 0) return of([]);
  return forkJoin(calls.map(outcomeOf)).pipe(map(valuesOrFirstError));
}

/** Like {@link settleAll}, but one at a time: a failure does not stop the calls after it. */
export function settleInOrder<T>(calls: Observable<T>[]): Observable<T[]> {
  return concat(...calls.map(outcomeOf)).pipe(toArray(), map(valuesOrFirstError));
}
