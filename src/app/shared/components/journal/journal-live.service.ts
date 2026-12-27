import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, fromEvent, timeout } from 'rxjs';

import { JournalStatus, JournalTypedLine } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { onPageReturn } from '../../utils/page-return.utils';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { JournalStream, OPEN_JOURNAL_STREAM } from './journal-stream';

const CHECK_EVERY_MS = 10_000;
/** While the stream is open, for what it says nothing about, such as a level-up. */
const CHECK_BESIDE_STREAM_MS = 60_000;

/** With `failing` it goes on trying. The other two have stopped. */
export type JournalConnection = 'live' | 'failing' | 'signedOut' | 'gone';

/**
 * Notices when a campaign's Journal has changed for this user. Provided and started by whatever shows
 * something of the Journal.
 *
 * The server says over a stream that something has changed, and only then is the status asked for. While
 * there is no stream, the status is asked for every 10 seconds instead. Nothing happens while the page is
 * out of sight.
 */
@Injectable()
export class JournalLive {
  private readonly journal = inject(JournalService);
  private readonly stream = new JournalStream(inject(OPEN_JOURNAL_STREAM), {
    changed: revision => this.onChanged(revision),
    typed: line => this.lastTypedLine.set(line),
    lost: isRefused => this.onStreamLost(isRefused),
  });

  private readonly lastStatus = signal<JournalStatus | null>(null);
  readonly status = this.lastStatus.asReadonly();
  /** Differs as soon as anything that this user may see has changed. */
  readonly revision = computed(() => this.status()?.revision ?? null);
  readonly connection = signal<JournalConnection>('live');
  private readonly lastTypedLine = signal<JournalTypedLine | null>(null);
  /**
   * For players: the line the GM is writing live, with each change. Null when the page as it is loaded is the
   * truth: after any other change, which may have hidden the line, and while there is no stream.
   */
  readonly typedLine = this.lastTypedLine.asReadonly();

  private campaignId: number | null = null;
  private request?: Subscription;
  private isChecking = false;
  /** Arrived during a check, whose answer may be from before. */
  private revisionMeanwhile: string | null = null;
  /** Answers in a row that nobody is signed in. */
  private refusals = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private nextCheckAt = Infinity;

  constructor() {
    onPageReturn(() => {
      // Signing in again happens in another tab, so that is worth another try.
      if (this.connection() !== 'gone') this.check();
    });
    fromEvent(document, 'visibilitychange').pipe(takeUntilDestroyed()).subscribe(() => {
      if (document.hidden) this.rest();
    });
    fromEvent(window, 'online').pipe(takeUntilDestroyed()).subscribe(() => {
      if (document.hidden || this.connection() === 'gone') return;
      // What was open went over the network that is gone, and might wait for an answer for a long time.
      this.rest();
      this.check();
    });
    inject(DestroyRef).onDestroy(() => this.rest());
  }

  start(campaignId: number): void {
    this.rest();
    this.campaignId = campaignId;
    this.refusals = 0;
    this.lastStatus.set(null);
    this.connection.set('live');
    this.check();
  }

  /** For whoever could not load something and tries again after the next check. */
  checkSoon(): void {
    const isStopped = this.connection() === 'signedOut' || this.connection() === 'gone';
    if (!this.isChecking && !isStopped) this.checkWithin(CHECK_EVERY_MS);
  }

  private rest(): void {
    this.request?.unsubscribe();
    this.isChecking = false;
    this.forgetNextCheck();
    this.stream.stop();
    this.lastTypedLine.set(null);
  }

  private check(): void {
    const campaignId = this.campaignId;
    if (campaignId === null || this.isChecking) return;

    this.forgetNextCheck();
    this.isChecking = true;
    this.revisionMeanwhile = null;
    this.request = this.journal.getStatus(campaignId)
      .pipe(timeout(ANSWER_TIMEOUT_MS))
      .subscribe({
        next: status => this.onAnswer(status, campaignId),
        error: (error: unknown) => this.onFailed(error instanceof HttpErrorResponse ? error.status : 0),
      });
  }

  private onAnswer(status: JournalStatus, campaignId: number): void {
    const wasFailing = this.connection() !== 'live';
    this.isChecking = false;
    this.refusals = 0;
    this.lastStatus.set(status);
    this.connection.set('live');

    // After a failure the server has just come back, so the stream needn't wait any longer.
    const needsStream = !this.stream.isStarted || (wasFailing && !this.stream.isOpen);
    if (needsStream && !document.hidden) this.stream.start(campaignId);

    if (this.revisionMeanwhile !== null && this.revisionMeanwhile !== status.revision) this.check();
    else this.waitForNextCheck();
  }

  private onFailed(status: number): void {
    this.isChecking = false;
    this.refusals = status === 401 ? this.refusals + 1 : 0;

    // A single 401 can also mean that the server could not reach its database.
    if (status === 404 || this.refusals > 1) {
      this.rest();
      this.connection.set(status === 404 ? 'gone' : 'signedOut');
    } else {
      this.connection.set('failing');
      this.waitForNextCheck();
    }
  }

  private onChanged(revision: string): void {
    this.lastTypedLine.set(null);
    if (this.isChecking) this.revisionMeanwhile = revision;
    else if (revision !== this.revision()) this.check();
    else this.waitForNextCheck();
  }

  private onStreamLost(isRefused: boolean): void {
    this.lastTypedLine.set(null);
    // The stream doesn't say why it was refused. The status does, for example after leaving the campaign.
    if (isRefused) this.check();
    else this.checkSoon();
  }

  private waitForNextCheck(): void {
    this.forgetNextCheck();
    const isCovered = this.stream.isOpen && this.connection() === 'live';
    this.checkWithin(isCovered ? CHECK_BESIDE_STREAM_MS : CHECK_EVERY_MS);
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
