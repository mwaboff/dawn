import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Signal, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent, timeout, timer } from 'rxjs';

import { JournalPing, JournalPoint } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { JournalLive } from '../journal-live.service';

/** More at the same time say nothing any more. */
const MOST = 5;
/** Somebody who looks elsewhere on the map has this long to notice. */
const NOTICE_MS = 6_000;
/** Whoever points speaks at the same time, so later it would only confuse. */
const SEND_WITHIN_MS = 5_000;
/** People can't point more often than this. It has waited somewhere, and is no longer about anything. */
const JAM = { pings: 8, withinMs: 100 };

export interface MapPing extends JournalPoint {
  readonly id: number;
  readonly name: string;
  readonly isMine: boolean;
  /** The others see it too. Always true for theirs. */
  readonly isSent: boolean;
}

/** Who is pointing at one map right now, one ping for each. Make it in a field of the component that shows the map. */
export class MapPings {
  private readonly journal = inject(JournalService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly shown = signal<readonly MapPing[]>([]);
  readonly all = this.shown.asReadonly();
  /** Why the last one of the user's own did not go out. */
  readonly problem = signal<string | null>(null);

  private ids = 0;
  /** The spots of the user's own pings since the map was opened. */
  private readonly own = new Set<string>();
  /** The arrival of the last few, in ms. */
  private arrivals: number[] = [];

  constructor(private readonly campaignId: Signal<number>, private readonly mapId: Signal<string>) {
    inject(JournalLive).pings.pipe(takeUntilDestroyed()).subscribe(ping => this.arrive(ping));
    // Whoever comes back is not to see where somebody pointed before.
    fromEvent(document, 'visibilitychange').pipe(filter(() => document.hidden), takeUntilDestroyed()).subscribe(() => this.shown.set([]));
  }

  send(spot: JournalPoint): void {
    const mapId = this.mapId();
    const point = marked(spot);
    const ping = this.show({ ...point, name: 'You', isMine: true, isSent: false });
    this.problem.set(null);
    this.journal.sendPing(this.campaignId(), mapId, point).pipe(timeout(SEND_WITHIN_MS), takeUntilDestroyed(this.destroyRef)).subscribe({
      complete: () => this.confirm(ping),
      error: (error: unknown) => {
        if (!this.shown().some(({ id, isSent }) => id === ping.id && !isSent)) return;
        this.remove(ping);
        this.problem.set(problemOf(error));
      },
    });
  }

  remove({ id }: MapPing): void {
    this.shown.update(pings => pings.filter(ping => ping.id !== id));
  }

  private arrive({ pageId, x, y, name }: JournalPing): void {
    const now = performance.now();
    this.arrivals = [...this.arrivals.filter(at => now - at < JAM.withinMs), now];
    if (this.arrivals.length > JAM.pings) {
      this.shown.update(pings => pings.filter(ping => ping.isMine));
      return;
    }
    if (pageId !== this.mapId()) return;
    // The server sends the user their own as well. It is on the map already, or was.
    if (this.isOwn({ x, y })) {
      const own = this.shown().find(ping => ping.isMine && ping.x === x);
      if (own) this.confirm(own);
      return;
    }
    this.expire(this.show({ x, y, name, isMine: false, isSent: true }));
  }

  private isOwn({ x, y }: JournalPoint): boolean {
    return this.own.has(`${x},${y}`);
  }

  private show(ping: Omit<MapPing, 'id'>): MapPing {
    const added = { ...ping, id: ++this.ids };
    if (ping.isMine) this.own.add(`${ping.x},${ping.y}`);
    // Whoever points again means the new spot.
    const others = this.shown().filter(({ name, isMine }) => name !== ping.name || isMine !== ping.isMine);
    this.shown.set([...others, added].slice(-MOST));
    return added;
  }

  private confirm({ id }: MapPing): void {
    const ping = this.shown().find(shown => shown.id === id);
    if (!ping || ping.isSent) return;
    this.shown.update(pings => pings.map(shown => (shown.id === id ? { ...shown, isSent: true } : shown)));
    this.expire(ping);
  }

  private expire(ping: MapPing): void {
    timer(NOTICE_MS).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.remove(ping));
  }
}

/** The same spot for every eye, and yet like no other, so that the user's own ping is known when it comes back. */
function marked({ x, y }: JournalPoint): JournalPoint {
  const mark = (at: number) => Math.min(Math.max(at, 0), 1) * (1 - 1e-6) + Math.random() * 1e-6;
  return { x: mark(x), y: mark(y) };
}

function problemOf(error: unknown): string {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  if (status === 400) return 'This campaign has ended, so nobody sees where you point.';
  if (status === 404) return 'Not sent. This map isn’t open to you any more.';
  if (status === 401) return 'Not sent. You are signed out.';
  return 'Not sent. Nobody saw where you pointed.';
}
