import { DestroyRef, Injectable, inject } from '@angular/core';
import { Observable, defer, filter, finalize, first, interval, map, startWith, tap } from 'rxjs';

import { AuthService } from '../../core/services/auth.service';

const CHECK_EVERY_MS = 50;
/** How long the user waits without any answer before they are asked. A queue waits longer before it gives up. */
const PATIENCE_MS = 5_000;

/** A part of the app that shows changes before the server has them. */
export interface ChangeKeeper {
  /** What the changes belong to, such as "fear 7". A page opened later for the same thing replaces one that was left. */
  about(): string;
  /** True while a change is still being typed, waiting its turn or on its way. */
  isSaving(): boolean;
  /**
   * Names everything that is not saved, also what is still on its way, because signing out cuts that
   * off. A `failedText()` names only what failed, for a page that is left while the rest goes on.
   */
  unsavedText(): string;
  /** Saves what is still being typed without waiting for a pause. */
  saveTyped?(): void;
  /** For a keeper that outlives its page. The others are forgotten when the user has signed out. */
  giveUp?(): void;
}

/** Tells a user who is about to lose changes which ones. */
export function losingChangesText(unsavedText: string): string {
  return `These changes are not saved and will be lost: ${unsavedText}.`;
}

let isNamed = false;

/** For a request whose change a {@link ChangeKeeper} names, so that it isn't "your last change" as well. */
export function namedByKeeper<T>(request$: Observable<T>): Observable<T> {
  return new Observable(subscriber => {
    isNamed = true;
    try {
      return request$.subscribe(subscriber);
    } finally {
      isNamed = false;
    }
  });
}

/**
 * Knows whether anything in the app is still being saved, also on a page the user has left, and what
 * is not saved. Pages with queues or typed text tell it through {@link watch}. Every other change is
 * a single request, which the interceptor `watchChanges` passes on.
 */
@Injectable({ providedIn: 'root' })
export class UnsavedChanges {
  private readonly authService = inject(AuthService);

  /** In the order they were opened, with the user who opened them. */
  private readonly keepers = new Map<ChangeKeeper, number | undefined>();
  private readonly left = new Set<ChangeKeeper>();
  private openRequests = 0;
  private openUnnamed = 0;
  private answers = 0;
  private hasUnnamedFailed = false;

  /** Watches a keeper, after its page was left too, as long as it has something to save or to name. Needs an injection context. */
  watch(keeper: ChangeKeeper): void {
    [...this.left].filter(other => !other.isSaving() && !other.unsavedText()).forEach(ended => this.forget(ended));
    this.keepers.set(keeper, this.authService.user()?.id);
    inject(DestroyRef).onDestroy(() => this.left.add(keeper));
  }

  /** Hands over what a page that was left still keeps about the same thing. */
  takeOver<T extends ChangeKeeper>(keeper: T): T | undefined {
    const userId = this.authService.user()?.id;
    const before = [...this.left].filter(other => other.about() === keeper.about() && this.keepers.get(other) === userId).at(-1);
    if (before) this.forget(before);
    return before as T | undefined;
  }

  watchRequest<T>(request$: Observable<T>): Observable<T> {
    return defer(() => {
      const unnamed = isNamed ? 0 : 1;
      this.openRequests++;
      this.openUnnamed += unnamed;
      return request$.pipe(
        tap({ error: () => (this.hasUnnamedFailed ||= unnamed > 0) }),
        finalize(() => {
          this.openRequests--;
          this.openUnnamed -= unnamed;
          this.answers++;
        }),
      );
    });
  }

  /** Waits until everything is saved or has failed, but not longer than {@link PATIENCE_MS} for any answer. */
  async saveAll(): Promise<void> {
    this.hasUnnamedFailed = false;
    let answers = this.answers;
    let quietSince = Date.now();
    this.saveTyped();
    while (this.isSaving() && Date.now() - quietSince < PATIENCE_MS) {
      await new Promise(resolve => setTimeout(resolve, CHECK_EVERY_MS));
      if (answers !== this.answers) {
        answers = this.answers;
        quietSince = Date.now();
      }
      // A refused save can leave an edit behind that waits for a pause again.
      this.saveTyped();
    }
  }

  isSaving(): boolean {
    return this.openRequests > 0 || this.current().some(keeper => keeper.isSaving());
  }

  /** Everything that is not saved, by name. Empty if nothing. */
  text(): string {
    const names = this.current().map(keeper => keeper.unsavedText());
    if (this.openUnnamed > 0 || this.hasUnnamedFailed) names.push('your last change');
    return names.filter(Boolean).join('; ');
  }

  /** For a user who has signed out. */
  giveUp(): void {
    for (const keeper of [...this.keepers.keys()]) {
      if (keeper.giveUp) keeper.giveUp();
      else this.forget(keeper);
    }
  }

  /** Emits once a condition holds. That can be at once. */
  when(isTrue: () => boolean): Observable<void> {
    return interval(CHECK_EVERY_MS).pipe(startWith(0), filter(isTrue), first(), map(() => undefined));
  }

  private saveTyped(): void {
    this.current().forEach(keeper => keeper.saveTyped?.());
  }

  /** Without what another user left, and without a page that a later one for the same thing has replaced. */
  private current(): ChangeKeeper[] {
    const userId = this.authService.user()?.id;
    return [...this.keepers]
      .filter(([keeper, owner]) => !this.left.has(keeper) || owner === userId)
      .map(([keeper]) => keeper)
      .filter((keeper, index, all) => keeper.isSaving() || !all.slice(index + 1).some(later => later.about() === keeper.about()));
  }

  private forget(keeper: ChangeKeeper): void {
    this.keepers.delete(keeper);
    this.left.delete(keeper);
  }
}
