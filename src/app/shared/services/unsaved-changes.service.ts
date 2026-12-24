import { HttpInterceptorFn } from '@angular/common/http';
import { DestroyRef, Injectable, inject } from '@angular/core';
import { Observable, defer, filter, finalize, first, interval, map, startWith, tap } from 'rxjs';

const CHECK_EVERY_MS = 50;
/** How long the user waits without any answer before they are asked. A queue waits longer before it gives up. */
const PATIENCE_MS = 5_000;

/** A part of the app that shows changes before the server has them. */
export interface ChangeKeeper {
  /** True while a change is still being typed, waiting its turn or on its way. */
  isSaving(): boolean;
  /** Names what is not saved, whether it is still being saved or failed, such as "Fear 5". */
  unsavedText?(): string;
  /** Saves what is still being typed without waiting for a pause. */
  saveTyped?(): void;
  /** For a user who was asked about everything in `unsavedText` and leaves all the same. */
  giveUp?(): void;
}

/** Tells a user who is about to lose changes which ones. */
export function losingChangesText(unsavedText: string): string {
  return `These changes are not saved and will be lost: ${unsavedText}.`;
}

/**
 * Knows whether anything in the app is still being saved, also on a page the user has left, and what
 * is not saved. Pages with queues or typed text tell it through {@link watch}. Every other change is
 * a single request, which {@link watchChanges} sees.
 */
@Injectable({ providedIn: 'root' })
export class UnsavedChanges {
  private readonly keepers = new Set<ChangeKeeper>();
  private readonly left = new Set<ChangeKeeper>();
  private readonly lost = new Set<string>();
  private openRequests = 0;
  private answers = 0;
  private hasLastFailed = false;

  /** Watches a keeper until its page is left and its last save has ended. Needs an injection context. */
  watch(keeper: ChangeKeeper): void {
    this.forgetEnded();
    this.keepers.add(keeper);
    inject(DestroyRef).onDestroy(() => this.left.add(keeper));
  }

  watchRequest<T>(request$: Observable<T>): Observable<T> {
    return defer(() => {
      this.openRequests++;
      return request$.pipe(
        tap({ next: () => (this.hasLastFailed = false), error: () => (this.hasLastFailed = true) }),
        finalize(() => {
          this.openRequests--;
          this.answers++;
        }),
      );
    });
  }

  /** For a page that takes a failed change off the screen, so that it can't name it later. */
  addLost(name: string): void {
    this.lost.add(name);
  }

  /** Forgets what failed before and is no longer on screen, so that only what fails from now on is named. */
  startOver(): void {
    this.forgetEnded();
    this.lost.clear();
    this.hasLastFailed = false;
  }

  /** Waits until everything is saved or has failed, but not longer than {@link PATIENCE_MS} for any answer. */
  async saveAll(): Promise<void> {
    let answers = this.answers;
    let quietSince = Date.now();
    this.saveTyped();
    while (this.isSaving() && Date.now() - quietSince < PATIENCE_MS) {
      await new Promise(resolve => setTimeout(resolve, CHECK_EVERY_MS));
      if (answers !== this.answers) {
        answers = this.answers;
        quietSince = Date.now();
      }
      // The page can still be used in the meantime.
      this.saveTyped();
    }
  }

  isSaving(): boolean {
    return this.openRequests > 0 || [...this.keepers].some(keeper => keeper.isSaving());
  }

  /** Everything that is not saved, by name. Empty if nothing. */
  text(): string {
    const names = new Set([...[...this.keepers].map(keeper => keeper.unsavedText?.()), ...this.lost].filter(Boolean));
    if (names.size === 0 && (this.openRequests > 0 || this.hasLastFailed)) return 'your last change';
    return [...names].join('; ');
  }

  giveUp(): void {
    this.keepers.forEach(keeper => keeper.giveUp?.());
  }

  /** Emits once the pages already left have saved what is meant. Before that, a load can bring older values. */
  whenLeftSaved(isMeant: (keeper: ChangeKeeper) => boolean): Observable<void> {
    return this.when(() => ![...this.left].some(keeper => isMeant(keeper) && keeper.isSaving()));
  }

  /** Emits once a condition holds. That can be at once. */
  when(isTrue: () => boolean): Observable<void> {
    return interval(CHECK_EVERY_MS).pipe(startWith(0), filter(isTrue), first(), map(() => undefined));
  }

  private saveTyped(): void {
    this.keepers.forEach(keeper => keeper.saveTyped?.());
  }

  private forgetEnded(): void {
    for (const keeper of this.left) {
      if (keeper.isSaving()) continue;
      this.left.delete(keeper);
      this.keepers.delete(keeper);
    }
  }
}

/** Lets {@link UnsavedChanges} see every request that changes something. */
export const watchChanges: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' ? next(request) : inject(UnsavedChanges).watchRequest(next(request));
