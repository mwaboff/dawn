import { InjectionToken, inject } from '@angular/core';

import { JournalTypedLine } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';

/** Null where there are no event streams, as in tests; the Journal then goes on with its checks. */
type OpenJournalStream = (campaignId: number) => EventSource | null;

export const OPEN_JOURNAL_STREAM = new InjectionToken<OpenJournalStream>('OPEN_JOURNAL_STREAM', {
  providedIn: 'root',
  factory: () => {
    const journal = inject(JournalService);
    return campaignId => (typeof EventSource === 'undefined'
      ? null
      : new EventSource(journal.streamUrl(campaignId), { withCredentials: true }));
  },
});

/** The server breaks every silence after 25 seconds, so after this one the connection is dead. */
const LONGEST_SILENCE_MS = 40_000;
/** After an answer that keeps the browser from connecting again by itself: too many streams, or no server. */
const TRY_AGAIN_MS = 30_000;
const LOOK_EVERY_MS = 5_000;

/** `EventSource.CLOSED`, which isn't there in tests. */
const CLOSED = 2;

export interface JournalStreamEvents {
  /** Also the first thing on every new connection. */
  changed(revision: string): void;
  typed(line: JournalTypedLine): void;
  /** Nothing arrives at the moment. `isRefused`: the browser has given up, and this waits before it tries again. */
  lost(isRefused: boolean): void;
}

/** The connection over which `core` says that a Journal has changed. Once started, it repairs itself until it is stopped. */
export class JournalStream {
  private campaignId = 0;
  private source: EventSource | null = null;
  private watch: ReturnType<typeof setInterval> | undefined;
  private waitingSince = 0;
  private patience = 0;
  private hasArrived = false;

  constructor(
    private readonly openStream: OpenJournalStream,
    private readonly events: JournalStreamEvents,
  ) {}

  get isStarted(): boolean {
    return this.watch !== undefined;
  }

  /** Only once something has arrived: a proxy that holds everything back looks connected as well. */
  get isOpen(): boolean {
    return this.hasArrived;
  }

  start(campaignId: number): void {
    this.stop();
    this.campaignId = campaignId;
    this.watch = setInterval(() => this.connectIfOverdue(), LOOK_EVERY_MS);
    this.connect();
  }

  stop(): void {
    clearInterval(this.watch);
    this.watch = undefined;
    this.disconnect();
  }

  private connect(): void {
    this.disconnect();
    this.wait(LONGEST_SILENCE_MS);
    const source = this.openStream(this.campaignId);
    this.source = source;
    source?.addEventListener('changed', ({ data }) => {
      this.onArrived();
      this.events.changed((JSON.parse(data) as { revision: string }).revision);
    });
    source?.addEventListener('line', ({ data }) => {
      this.onArrived();
      this.events.typed(JSON.parse(data) as JournalTypedLine);
    });
    source?.addEventListener('beat', () => this.onArrived());
    source?.addEventListener('error', () => {
      const isRefused = source.readyState === CLOSED;
      if (isRefused) this.wait(TRY_AGAIN_MS);
      this.hasArrived = false;
      this.events.lost(isRefused);
    });
  }

  private disconnect(): void {
    this.source?.close();
    this.source = null;
    this.hasArrived = false;
  }

  private onArrived(): void {
    this.hasArrived = true;
    this.wait(LONGEST_SILENCE_MS);
  }

  private wait(ms: number): void {
    this.waitingSince = Date.now();
    this.patience = ms;
  }

  /** Looks at the clock, because timers stand still while a computer sleeps. The clock can also be set back. */
  private connectIfOverdue(): void {
    if (Math.abs(Date.now() - this.waitingSince) < this.patience) return;
    this.connect();
    this.events.lost(false);
  }
}
