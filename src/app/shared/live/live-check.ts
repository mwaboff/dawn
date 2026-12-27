import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, fromEvent, timeout } from 'rxjs';

import { onPageReturn } from '../utils/page-return.utils';
import { ANSWER_TIMEOUT_MS } from '../utils/save-queue';
import { LiveConnection, LiveTopic } from './live-connection.service';

const CHECK_EVERY_MS = 10_000;
/** While the topic is covered, for what the connection says nothing about. */
const CHECK_WHILE_COVERED_MS = 60_000;

/** With `failing` it goes on trying. The other two have stopped. */
export type LiveCheckState = 'live' | 'failing' | 'signedOut' | 'gone';

export interface LiveCheckOptions<T> {
  /** Whether the answer already has what this `changed` is about. Without it, every `changed` is asked about. */
  isKnown?(data: unknown, answer: T): boolean;
  /** Every message of the topic, `changed` included. */
  heard?(type: string, data: unknown): void;
  /** Messages can be missed from now on, so what they said before no longer counts. */
  lost?(): void;
}

/**
 * Keeps the answer to one request current. It asks at once when the server says that the topic has changed,
 * and every 10 seconds while the server can't say so. It rests while the page is out of sight.
 *
 * Create it where `inject` works. It stops with the component or service that created it.
 */
export class LiveCheck<T> {
  private readonly live = inject(LiveConnection);

  private readonly lastAnswer = signal<T | null>(null);
  /** The last one stays while asking fails. Each is a new object, also when it says the same. */
  readonly answer = this.lastAnswer.asReadonly();
  private readonly state = signal<LiveCheckState>('live');
  readonly connection = this.state.asReadonly();

  /** Set by `start`, before anything can ask for it. */
  private topic!: LiveTopic;
  private load: (() => Observable<T>) | null = null;
  private stopListening: (() => void) | undefined;
  private request?: Subscription;
  private isChecking = false;
  /** What came with a `changed` during a check, whose answer may be from before. */
  private changedMeanwhile: { readonly data: unknown } | null = null;
  /** Answers in a row that nobody is signed in. */
  private refusals = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private nextCheckAt = Infinity;

  constructor(private readonly options: LiveCheckOptions<T> = {}) {
    onPageReturn(() => {
      // Signing in again happens in another tab, so that is worth another try.
      if (this.state() !== 'gone') this.check();
    });
    fromEvent(document, 'visibilitychange').pipe(takeUntilDestroyed()).subscribe(() => {
      if (document.hidden) this.rest();
    });
    fromEvent(window, 'online').pipe(takeUntilDestroyed()).subscribe(() => {
      if (document.hidden || this.state() === 'gone') return;
      // The request went over the network that is gone, and might wait for an answer for a long time.
      this.rest();
      this.check();
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Takes the place of what it was started for before. */
  start(topic: LiveTopic, load: () => Observable<T>): void {
    this.stop();
    this.topic = topic;
    this.load = load;
    this.refusals = 0;
    this.lastAnswer.set(null);
    this.state.set('live');
    this.check();
  }

  stop(): void {
    this.load = null;
    this.rest();
    this.endListening();
  }

  /** For whoever could not load something and tries again after the next check. */
  checkSoon(): void {
    const isStopped = this.state() === 'signedOut' || this.state() === 'gone';
    if (!this.isChecking && !isStopped) this.checkWithin(CHECK_EVERY_MS);
  }

  private rest(): void {
    this.request?.unsubscribe();
    this.isChecking = false;
    this.forgetNextCheck();
  }

  private endListening(): void {
    if (!this.stopListening) return;
    this.stopListening();
    this.stopListening = undefined;
    this.options.lost?.();
  }

  private check(): void {
    if (this.load === null || this.isChecking) return;

    this.forgetNextCheck();
    this.isChecking = true;
    this.changedMeanwhile = null;
    this.request = this.load().pipe(timeout(ANSWER_TIMEOUT_MS)).subscribe({
      next: answer => this.onAnswer(answer),
      error: (error: unknown) => this.onFailed(error instanceof HttpErrorResponse ? error.status : 0),
    });
  }

  private onAnswer(answer: T): void {
    const wasFailing = this.state() !== 'live';
    this.isChecking = false;
    this.refusals = 0;
    this.lastAnswer.set(answer);
    this.state.set('live');

    this.stopListening ??= this.live.listen(this.topic, {
      heard: (type, data) => this.onHeard(type, data),
      lost: isRefused => this.onLost(isRefused),
    });
    if (wasFailing) this.live.tryNow();

    if (this.changedMeanwhile !== null && !this.isKnown(this.changedMeanwhile.data)) this.check();
    else this.waitForNextCheck();
  }

  private onFailed(status: number): void {
    this.isChecking = false;
    this.refusals = status === 401 ? this.refusals + 1 : 0;

    // A single 401 can also mean that the server could not reach its database.
    if (status === 404 || this.refusals > 1) {
      this.rest();
      this.endListening();
      this.state.set(status === 404 ? 'gone' : 'signedOut');
    } else {
      this.state.set('failing');
      this.waitForNextCheck();
    }
  }

  private onHeard(type: string, data: unknown): void {
    this.options.heard?.(type, data);
    if (type !== 'changed') return;
    if (this.isChecking) this.changedMeanwhile = { data };
    else if (!this.isKnown(data)) this.check();
  }

  private onLost(isRefused: boolean): void {
    this.options.lost?.();
    // The connection doesn't say why it was refused. The answer does, for example after leaving a campaign.
    if (isRefused) this.check();
    else this.checkSoon();
  }

  private isKnown(data: unknown): boolean {
    const answer = this.lastAnswer();
    return answer !== null && this.options.isKnown?.(data, answer) === true;
  }

  private waitForNextCheck(): void {
    const isCovered = this.live.isCovering(this.topic) && this.state() === 'live';
    this.checkWithin(isCovered ? CHECK_WHILE_COVERED_MS : CHECK_EVERY_MS);
  }

  /** Never puts off a check that is due sooner. Nobody is looking at a hidden page; the next check is when they come back. */
  private checkWithin(ms: number): void {
    const at = Date.now() + ms;
    if (at >= this.nextCheckAt || document.hidden) return;
    clearTimeout(this.timer);
    this.nextCheckAt = at;
    this.timer = setTimeout(() => this.check(), ms);
  }

  private forgetNextCheck(): void {
    clearTimeout(this.timer);
    this.nextCheckAt = Infinity;
  }
}
