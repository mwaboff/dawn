import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';

import { environment } from '../../../environments/environment';

/** Features that start on the same page ask for their topics together. */
const TOGETHER_MS = 200;
/** The server breaks every silence after 25 seconds, so after this one the connection is dead. */
const LONGEST_SILENCE_MS = 40_000;
/** After an answer that keeps the browser from connecting again by itself: too many connections, or no server. */
const TRY_AGAIN_MS = 30_000;
const LOOK_EVERY_MS = 5_000;
/** The server refuses a connection for more. */
const MOST_TOPICS = 10;

/** A feature and an ID. */
export type LiveTopic = `${string}:${number}`;

/** Without a topic it only says that the connection is alive. */
interface LiveMessage {
  readonly topic?: LiveTopic;
  readonly type: string;
  readonly data?: unknown;
}

export interface LiveListener {
  /** `changed` comes first on every new connection, and then whenever the user may see something new. */
  heard(type: string, data: unknown): void;
  /**
   * Nothing arrives for this topic at the moment, so what came last may be out of date. `isRefused`: the server
   * wouldn't open the connection or doesn't know the topic. An ordinary request can tell why.
   */
  lost(isRefused: boolean): void;
}

/**
 * The page's one connection over which the server says what has changed. Everything on the page listens to it,
 * each to a topic of its own, such as `party:12`. It is open while somebody listens and the page
 * is in sight, and repairs itself.
 */
@Injectable({ providedIn: 'root' })
export class LiveConnection {
  private readonly listeners = new Map<LiveTopic, Set<LiveListener>>();
  private source: EventSource | null = null;
  /** The topics this connection was opened for. */
  private asked = new Set<LiveTopic>();
  /** Those that have said `changed` on this connection, with what they said last. */
  private readonly covered = new Map<LiveTopic, unknown>();
  /** Those the server says nothing more about on this connection. */
  private readonly ended = new Set<LiveTopic>();
  /** Only then is it known to work: a proxy that holds everything back looks connected as well. */
  private hasArrived = false;

  private opening: ReturnType<typeof setTimeout> | undefined;
  private watch: ReturnType<typeof setInterval> | undefined;
  private waitingSince = 0;
  private patience = 0;

  constructor() {
    fromEvent(document, 'visibilitychange').pipe(takeUntilDestroyed()).subscribe(() => {
      if (document.hidden) {
        this.close();
        this.tellAllLost(false);
      } else {
        this.connect();
      }
    });
    fromEvent(window, 'online').pipe(takeUntilDestroyed()).subscribe(() => {
      // What was open went over the network that is gone.
      this.connect();
      this.tellAllLost(false);
    });
    inject(DestroyRef).onDestroy(() => this.close());
  }

  /** Until the returned function is called. The listener is never called before this has returned. */
  listen(topic: LiveTopic, listener: LiveListener): () => void {
    const ofTopic = this.listeners.get(topic) ?? new Set();
    this.listeners.set(topic, ofTopic.add(listener));
    if (this.covered.has(topic)) queueMicrotask(() => this.tellLastChange(topic, listener));
    else if (!this.isAsked(topic)) this.connectSoon();

    return () => {
      ofTopic.delete(listener);
      if (ofTopic.size === 0 && this.listeners.get(topic) === ofTopic) this.listeners.delete(topic);
      if (this.listeners.size === 0) this.close();
    };
  }

  /** Whether everything new about the topic arrives at the moment. */
  isCovering(topic: LiveTopic): boolean {
    return this.covered.has(topic);
  }

  /** For whoever has just reached the server again: there is no reason left to wait. */
  tryNow(): void {
    // Not for a single topic that was lost: the others would pay for it.
    if (!this.hasArrived) this.connectSoon();
  }

  private isAsked(topic: LiveTopic): boolean {
    return this.asked.has(topic) && !this.ended.has(topic);
  }

  private connectSoon(): void {
    this.opening ??= setTimeout(() => {
      this.opening = undefined;
      // It can have begun to work by itself meanwhile.
      const isComplete = [...this.listeners.keys()].every(topic => this.isAsked(topic));
      if (!this.hasArrived || !isComplete) this.connect();
    }, TOGETHER_MS);
  }

  private connect(): void {
    this.close();
    if (this.listeners.size === 0 || document.hidden || typeof EventSource === 'undefined') return;

    this.asked = new Set([...this.listeners.keys()].slice(0, MOST_TOPICS));
    if (this.listeners.size > MOST_TOPICS) console.error(`Live updates: only the first ${MOST_TOPICS} topics are connected.`, [...this.listeners.keys()]);
    this.watch = setInterval(() => this.connectIfOverdue(), LOOK_EVERY_MS);
    this.wait(LONGEST_SILENCE_MS);
    const source = new EventSource(`${environment.apiUrl}/live?on=${[...this.asked].join()}`, { withCredentials: true });
    this.source = source;
    source.addEventListener('message', ({ data }) => this.onMessage(JSON.parse(data) as LiveMessage));
    source.addEventListener('error', () => {
      const isRefused = source.readyState === EventSource.CLOSED;
      if (isRefused) this.wait(TRY_AGAIN_MS);
      this.forgetWhatArrived();
      this.tellAllLost(isRefused);
    });
  }

  private close(): void {
    clearTimeout(this.opening);
    this.opening = undefined;
    clearInterval(this.watch);
    this.source?.close();
    this.source = null;
    this.asked.clear();
    this.forgetWhatArrived();
  }

  private onMessage({ topic, type, data }: LiveMessage): void {
    this.hasArrived = true;
    this.wait(LONGEST_SILENCE_MS);
    if (topic === undefined) return;

    if (type === 'gone' || type === 'lost') {
      this.covered.delete(topic);
      this.ended.add(topic);
      if (this.ended.size === this.asked.size) this.pause();
      this.tell([topic], listener => listener.lost(type === 'gone'));
      return;
    }
    if (type === 'changed') this.covered.set(topic, data);
    this.tell([topic], listener => listener.heard(type, data));
  }

  /** The server ends a connection without topics, and the browser would ask for the same ones every few seconds. */
  private pause(): void {
    this.source?.close();
    this.asked.clear();
    this.forgetWhatArrived();
    this.wait(TRY_AGAIN_MS);
  }

  private forgetWhatArrived(): void {
    this.covered.clear();
    this.ended.clear();
    this.hasArrived = false;
  }

  private tellLastChange(topic: LiveTopic, joined: LiveListener): void {
    if (!this.covered.has(topic)) return;
    this.tell([topic], listener => {
      if (listener === joined) listener.heard('changed', this.covered.get(topic));
    });
  }

  private tellAllLost(isRefused: boolean): void {
    this.tell([...this.listeners.keys()], listener => listener.lost(isRefused));
  }

  /** Leaves out whoever has ended meanwhile. A mistake in one feature keeps nothing from the others. */
  private tell(topics: LiveTopic[], say: (listener: LiveListener) => void): void {
    const all = topics.flatMap(topic => [...this.listeners.get(topic) ?? []].map(listener => ({ topic, listener })));
    for (const { topic, listener } of all) {
      if (!this.listeners.get(topic)?.has(listener)) continue;
      try {
        say(listener);
      } catch (error) {
        console.error(`Live updates: a listener of ${topic} failed.`, error);
      }
    }
  }

  private wait(ms: number): void {
    this.waitingSince = Date.now();
    this.patience = ms;
  }

  /** Looks at the clock, because timers stand still while a computer sleeps. The clock can also be set back. */
  private connectIfOverdue(): void {
    if (Math.abs(Date.now() - this.waitingSince) < this.patience) return;
    this.connect();
    this.tellAllLost(false);
  }
}
