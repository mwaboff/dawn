import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, Subject, catchError, defer, switchMap, tap } from 'rxjs';

import { CountdownResponse, CreateCountdownRequest, UpdateCountdownRequest } from '../../../shared/models/countdown-api.model';
import { CountdownService } from '../../../shared/services/countdown.service';
import { ChangeKeeper, UnsavedChanges } from '../../../shared/services/unsaved-changes.service';
import { onPageReturn } from '../../../shared/utils/page-return.utils';
import { SaveQueue } from '../../../shared/utils/save-queue';
import { GmScreenContext } from './gm-screen-context.service';

const VALUE = 'value';

/** What couldn't be done to a countdown. */
export type CountdownFailure = 'save' | 'delete';

/** Something that happened to a countdown and that the GM has to see, wherever they are looking. */
export interface CountdownNotice {
  readonly id: number;
  readonly text: string;
  /** Whether putting a segment back undoes it. A loop has started over by then. */
  readonly undoable: boolean;
}

/**
 * The campaign's countdowns and their saves. Provided by the campaign page, like {@link GmScreenContext}.
 *
 * Every countdown has a queue of its own, so a slow save of one doesn't hold up the others. The list is
 * loaded again when the GM comes back to the page; a value that isn't saved yet stays on screen.
 */
@Injectable()
export class CampaignCountdowns implements ChangeKeeper {
  private readonly context = inject(GmScreenContext);
  private readonly countdownService = inject(CountdownService);
  private readonly unsavedChanges = inject(UnsavedChanges);
  private readonly destroyRef = inject(DestroyRef);

  readonly countdowns = signal<readonly CountdownResponse[]>([]);
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly failures = signal<ReadonlyMap<number, CountdownFailure>>(new Map());
  /** Newest first. Each stays until the GM has seen it. */
  readonly notices = signal<readonly CountdownNotice[]>([]);

  private readonly queues = new Map<number, SaveQueue>();
  private readonly adds = new SaveQueue(() => EMPTY, this.context.isSameUser);
  private readonly loads = new Subject<void>();
  /** What the server had before a change that isn't saved yet. Otherwise what is on screen. */
  private readonly confirmed = new Map<number, CountdownResponse>();
  /** Changed after the last load was sent, so that load may not know about it. */
  private readonly newerThanLoad = new Set<number>();
  private readonly deletedIds = new Set<number>();

  constructor() {
    this.unsavedChanges.watch(this);
    this.loads.pipe(switchMap(() => this.load()), takeUntilDestroyed()).subscribe();
    effect(() => {
      if (this.context.campaignId() === null) return;
      untracked(() => {
        if (!this.takeOver()) this.reload();
      });
    });
    onPageReturn(() => this.reload());
  }

  reload(): void {
    this.loads.next();
  }

  /** Counts from the value it has now, because a second quick click comes before the page shows the first. */
  change(id: number, by: number): void {
    const countdown = this.find(id);
    if (countdown) this.setValue(id, countdown.currentValue + by);
  }

  setValue(id: number, value: number): void {
    const countdown = this.find(id);
    if (!countdown) return;
    const currentValue = Math.min(countdown.startingValue, Math.max(0, value));
    if (currentValue === countdown.currentValue) return;

    this.replace({ ...countdown, currentValue });
    if (currentValue > 0) this.notices.update(all => all.filter(notice => notice.id !== id || !notice.undoable));
    // A loop is only sure once the server has answered: see `save`.
    else if (countdown.loopBehavior === 'NONE') this.announceZero(countdown);
    this.save(id, currentValue);
  }

  /** Changes what a countdown is, not where it stands. */
  edit(id: number, request: UpdateCountdownRequest): Observable<CountdownResponse> {
    return this.queueOf(id).add(this.countdownService.updateCountdown(id, request).pipe(
      tap({
        next: saved => this.takeSaved(saved),
        error: (error: unknown) => this.reloadIfGone(id, error),
      }),
    ));
  }

  dismissNotice(id: number): void {
    this.notices.update(all => all.filter(notice => notice.id !== id));
  }

  /** What could not be saved, by name. Empty if nothing. */
  failedText(): string {
    return this.textOf(id => this.failures().get(id) === 'save');
  }

  readonly about = () => `countdowns ${this.context.campaignId()}`;

  isSaving(): boolean {
    return [this.adds, ...this.queues.values()].some(queue => queue.isBusy());
  }

  unsavedText(): string {
    return this.textOf(id => this.isValueUnsaved(id));
  }

  /** For a GM who leaves although values could not be saved. */
  giveUpFailedValues(): void {
    this.failures().forEach((_, id) => this.queues.get(id)?.giveUp(VALUE));
    this.failures.set(new Map());
  }

  /** True while a value is waiting, on its way or failed. */
  hasUnsavedValues(): boolean {
    return this.countdowns().some(({ id }) => this.isValueUnsaved(id));
  }

  add(request: CreateCountdownRequest): Observable<CountdownResponse> {
    return this.adds.add(this.countdownService.createCountdown(request).pipe(
      tap(created => {
        this.newerThanLoad.add(created.id);
        this.confirmed.set(created.id, created);
        this.countdowns.update(all => [...all.filter(({ id }) => id !== created.id), created]);
      }),
    ));
  }

  remove(id: number): void {
    const countdown = this.find(id);
    if (!countdown) return;
    this.setFailure(id, null);
    this.dismissNotice(id);
    this.deletedIds.add(id);
    this.countdowns.update(all => all.filter(item => item !== countdown));

    this.queueOf(id).add(this.countdownService.deleteCountdown(id)).subscribe({
      error: (error: unknown) => {
        if (isGone(error)) return;
        this.deletedIds.delete(id);
        this.newerThanLoad.add(id);
        this.countdowns.update(all => [...all, countdown].sort((a, b) => a.displayOrder - b.displayOrder));
        this.setFailure(id, 'delete');
      },
    });
  }

  retry(id: number): void {
    const countdown = this.find(id);
    if (!countdown) return;
    if (this.failures().get(id) === 'delete') {
      this.remove(id);
    } else if (firesAtZero(countdown)) {
      // Sending 0 twice would make it loop twice, so look first whether the last try got through.
      this.load().subscribe({
        complete: () => {
          const isStillUnsaved = this.find(id)?.currentValue === 0 && this.queueOf(id).isUnsaved(VALUE);
          if (isStillUnsaved && !this.loadFailed()) this.save(id, 0);
        },
      });
    } else {
      this.save(id, countdown.currentValue);
    }
  }

  private save(id: number, value: number): void {
    this.setFailure(id, null);
    // Not tied to the page: a save that is waiting when the GM leaves still has to finish.
    this.queueOf(id).addLatest(VALUE, this.countdownService.updateCountdownValue(id, value)).subscribe({
      next: saved => {
        this.setFailure(id, null);
        this.takeSaved(saved);
        const wasUndoneMeanwhile = this.queueOf(id).isUnsaved(VALUE);
        if (value === 0 && saved.loopBehavior !== 'NONE' && !wasUndoneMeanwhile) this.announceZero(saved);
      },
      error: (error: unknown) => {
        this.setFailure(id, 'save');
        this.reloadIfGone(id, error);
      },
    });
  }

  private takeSaved(saved: CountdownResponse): void {
    this.newerThanLoad.add(saved.id);
    this.confirmed.set(saved.id, saved);
    this.replace(this.withUnsavedValue(saved));
  }

  private reloadIfGone(id: number, error: unknown): void {
    if (!isGone(error)) return;
    const name = this.find(id)?.name;
    if (name) this.notify({ id, text: `${name} was deleted by another GM.`, undoable: false });
    this.reload();
  }

  private announceZero(countdown: CountdownResponse): void {
    this.notify({ id: countdown.id, text: zeroText(countdown), undoable: countdown.loopBehavior === 'NONE' });
  }

  private notify(notice: CountdownNotice): void {
    this.notices.update(all => [notice, ...all.filter(({ id }) => id !== notice.id)]);
  }

  private load(): Observable<unknown> {
    return defer(() => {
      const campaignId = this.context.campaignId();
      if (campaignId === null) return EMPTY;
      this.newerThanLoad.clear();
      return this.countdownService.getCountdowns(campaignId).pipe(
        tap(loaded => {
          this.takeLoaded(loaded);
          this.loading.set(false);
          this.loadFailed.set(false);
        }),
        catchError(() => {
          this.loading.set(false);
          this.loadFailed.set(true);
          return EMPTY;
        }),
      );
    });
  }

  /**
   * A GM who comes straight back finds a new page, while the one before may still be saving. This page
   * then goes on with the same values and queues, and loads the list once the other one is done.
   */
  private takeOver(): boolean {
    const before = this.unsavedChanges.takeOver<CampaignCountdowns>(this);
    if (!before) return false;

    before.queues.forEach((queue, id) => this.queues.set(id, queue));
    this.countdowns.set(before.countdowns());
    this.loading.set(before.loading());
    this.unsavedChanges.when(() => !before.isSaving()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.queues.forEach((queue, id) => {
        if (queue.isUnsaved(VALUE) && !queue.isBusy()) this.setFailure(id, 'save');
      });
      this.reload();
    });
    return true;
  }

  private takeLoaded(loaded: readonly CountdownResponse[]): void {
    const newer = this.countdowns().filter(({ id }) => this.newerThanLoad.has(id));
    const added = newer.filter(({ id }) => !loaded.some(item => item.id === id));
    const known = loaded
      .filter(({ id }) => !this.deletedIds.has(id))
      .map(item => newer.find(({ id }) => id === item.id) ?? this.afterLoad(item));
    this.countdowns.set([...known, ...added]);
  }

  private afterLoad(loaded: CountdownResponse): CountdownResponse {
    const { id } = loaded;
    if (this.didFireAfterAll(loaded)) {
      this.queueOf(id).giveUp(VALUE);
      this.setFailure(id, null);
      this.announceZero(loaded);
    }
    if (!this.queueOf(id).isUnsaved(VALUE)) this.confirmed.set(id, loaded);
    return this.withUnsavedValue(loaded);
  }

  /** Whether a countdown looped although the save that brought it to 0 seemed to fail. */
  private didFireAfterAll(loaded: CountdownResponse): boolean {
    const mine = this.find(loaded.id);
    const before = this.confirmed.get(loaded.id);
    if (!mine || !before || !firesAtZero(mine) || this.failures().get(loaded.id) !== 'save') return false;
    return loaded.currentValue !== before.currentValue || loaded.startingValue !== before.startingValue;
  }

  private withUnsavedValue(countdown: CountdownResponse): CountdownResponse {
    const mine = this.find(countdown.id);
    if (!mine || !this.queueOf(countdown.id).isUnsaved(VALUE)) return countdown;
    return { ...countdown, currentValue: Math.min(mine.currentValue, countdown.startingValue) };
  }

  private isValueUnsaved(id: number): boolean {
    return this.queues.get(id)?.isUnsaved(VALUE) ?? false;
  }

  private textOf(isMeant: (id: number) => boolean): string {
    return this.countdowns()
      .filter(({ id }) => isMeant(id))
      .map(({ name }) => `Countdown: ${name}`)
      .join('; ');
  }

  private queueOf(id: number): SaveQueue {
    let queue = this.queues.get(id);
    if (!queue) {
      // Nothing to recover after a missing answer: the value stays on screen as unsaved.
      queue = new SaveQueue(() => EMPTY, this.context.isSameUser);
      this.queues.set(id, queue);
    }
    return queue;
  }

  private setFailure(id: number, failure: CountdownFailure | null): void {
    this.failures.update(current => {
      const next = new Map(current);
      if (failure) next.set(id, failure);
      else next.delete(id);
      return next;
    });
  }

  private replace(countdown: CountdownResponse): void {
    this.countdowns.update(all => all.map(item => (item.id === countdown.id ? countdown : item)));
  }

  private find(id: number): CountdownResponse | undefined {
    return this.countdowns().find(item => item.id === id);
  }
}

function firesAtZero({ currentValue, loopBehavior }: CountdownResponse): boolean {
  return currentValue === 0 && loopBehavior !== 'NONE';
}

/** @param countdown as it is after a loop has started over */
function zeroText({ name, loopBehavior, startingValue, note }: CountdownResponse): string {
  const next = startingValue === 0 ? ' for the last time' : ` and starts again at ${startingValue}`;
  return `${name} reached zero${loopBehavior === 'NONE' ? '' : next}. ${note ?? ''}`.trim();
}

function isGone(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}
