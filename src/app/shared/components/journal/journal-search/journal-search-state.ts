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

/** One request: the words, and the state of the Journal they are asked for. */
interface Asked {
  readonly query: string;
  readonly revision: string;
  readonly attempt: number;
}

interface Answer extends Asked {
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
  private readonly asked = computed<Asked | null>(() => {
    const revision = this.store.index()?.revision;
    return this.isSearching() && revision !== undefined ? { query: this.query(), revision, attempt: this.attempt() } : null;
  }, { equal: (a, b) => a?.query === b?.query && a?.revision === b?.revision && a?.attempt === b?.attempt });

  /** Only the latest request is listened to, so a late answer to an earlier one changes nothing. */
  private readonly answer = toSignal(toObservable(this.asked).pipe(
    switchMap(asked => (asked === null ? of(null) : timer(TYPING_PAUSE_MS).pipe(
      switchMap(() => this.store.search(asked.query).pipe(timeout(ANSWER_TIMEOUT_MS))),
      map((hits): Answer => ({ ...asked, hits })),
      catchError(() => of<Answer>({ ...asked, hits: null })),
    ))),
  ), { initialValue: null });

  /** An answer from before the Journal changed doesn't hold: something in it may have been taken back. */
  private readonly latest = computed(() => {
    const answer = this.answer();
    return this.isSearching() && answer?.revision === this.store.index()?.revision ? answer : null;
  });
  /** `hits` are those of the words in the field. */
  readonly isAnswered = computed(() => this.latest()?.query === this.query() && this.latest()?.attempt === this.attempt());
  /** Null while there is nothing to show. The hits for what was typed before stay until the next ones are here. */
  readonly hits = computed(() => this.latest()?.hits ?? null);
  readonly isFailed = computed(() => this.isAnswered() && this.hits() === null);

  constructor() {
    // A search that failed is sent again once the server answers again.
    effect(() => {
      if (this.live.status()) untracked(() => {
        if (this.isFailed()) this.retry();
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
}
