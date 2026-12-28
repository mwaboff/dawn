import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, switchMap, timeout, timer } from 'rxjs';

import { ANSWER_TIMEOUT_MS } from '../../../utils/save-queue';
import { AnyJournalSearchHit } from '../journal-contents';
import { JournalLive } from '../journal-live.service';
import { JournalStore } from '../journal-store.service';

/** `core` answers nothing shorter. */
const MIN_LETTERS = 2;
/** So that a word typed in one go is asked for once. */
export const TYPING_PAUSE_MS = 150;

/** One request. */
interface Asked {
  readonly query: string;
  /** Counts the taps on "Try again". */
  readonly attempt: number;
  /** Counts the times the same is asked again on its own. */
  readonly round: number;
}

interface Answer extends Asked {
  /** The state of the Journal when it was asked. */
  readonly revision: string | undefined;
  /** Null if it could not be loaded. */
  readonly hits: readonly AnyJournalSearchHit[] | null;
}

/**
 * What one Journal view is searching for, and what was found. The view keeps it, so that a hit can be opened
 * and the others are still there afterwards. It is only here in memory: the words never reach the address or
 * the browser's history.
 */
@Injectable()
export class JournalSearchState {
  private readonly store = inject(JournalStore);
  private readonly live = inject(JournalLive);

  /** As typed. */
  readonly words = signal('');
  /** The field was opened by its button, where it isn't on screen by itself. */
  readonly isOpen = signal(false);
  readonly query = computed(() => this.words().trim());
  readonly isSearching = computed(() => this.query().length >= MIN_LETTERS);

  private readonly attempt = signal(0);
  private readonly round = signal(0);
  private readonly asked = computed<Asked | null>(() => (this.isSearching() && this.store.index()
    ? { query: this.query(), attempt: this.attempt(), round: this.round() }
    : null
  ), { equal: (a, b) => a?.query === b?.query && a?.attempt === b?.attempt && a?.round === b?.round });

  /** Only the latest request is listened to, so a late answer to an earlier one changes nothing. */
  private readonly answer = toSignal(toObservable(this.asked).pipe(
    switchMap(asked => (asked === null ? of(null) : timer(TYPING_PAUSE_MS).pipe(switchMap(() => {
      const revision = this.store.index()?.revision;
      return this.store.search(asked.query).pipe(
        timeout(ANSWER_TIMEOUT_MS),
        map((hits): Answer => ({ ...asked, revision, hits })),
        catchError(() => {
          this.live.checkSoon();
          return of<Answer>({ ...asked, revision, hits: null });
        }),
      );
    })))),
  ), { initialValue: null });

  /** The last answer, which may be to words typed a moment ago or from before the Journal changed. */
  private readonly latest = computed(() => (this.isSearching() ? this.answer() : null));
  /** The words that `hits` are for. */
  readonly answered = computed(() => this.latest()?.query);
  /** `hits` are those of the words in the field. */
  readonly isAnswered = computed(() => this.answered() === this.query() && this.latest()?.attempt === this.attempt());
  /** No request is on its way. */
  private readonly isSettled = computed(() => this.isAnswered() && this.latest()?.round === this.round());
  /**
   * Null while there is nothing to show. They stay until the next answer is here, so that nothing moves under a
   * finger, except those whose page is no longer in the lists.
   */
  readonly hits = computed(() => {
    const hits = this.latest()?.hits;
    if (!hits) return null;
    const listed = new Set(this.store.index()?.pages.map(page => page.id));
    return hits.filter(hit => listed.has(hit.pageId));
  });
  readonly isFailed = computed(() => this.isAnswered() && this.hits() === null);

  constructor() {
    // The Journal changed since this was asked. One request at a time, or a slow one would never be answered.
    effect(() => {
      if (this.isSettled() && this.latest()?.revision !== this.store.index()?.revision) untracked(() => this.askAgain());
    });
    // A search that failed is sent again once the server answers again. It still says so meanwhile.
    effect(() => {
      if (this.live.status()) untracked(() => {
        if (this.isSettled() && this.isFailed()) this.askAgain();
      });
    });
  }

  retry(): void {
    this.attempt.update(attempt => attempt + 1);
  }

  close(): void {
    this.words.set('');
    this.isOpen.set(false);
  }

  private askAgain(): void {
    this.round.update(round => round + 1);
  }
}
