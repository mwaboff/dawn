import { computed, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { vi } from 'vitest';

import { JournalConnection, JournalLive } from '../components/journal/journal-live.service';
import { JournalPing, JournalStatus, JournalTypedLine } from '../models/journal-api.model';

export type FakeJournalLive = ReturnType<typeof fakeJournalLive>;

/** What is heard of a Journal, as a test says it. Provide it as `JournalLive`. */
export function fakeJournalLive() {
  const status = signal<JournalStatus | null>(null);
  let checks = 0;
  const live = {
    status,
    revision: computed(() => status()?.revision ?? null),
    connection: signal<JournalConnection>('live'),
    typedLine: signal<JournalTypedLine | null>(null),
    pings: new Subject<JournalPing>(),
    start: vi.fn(),
    checkSoon: vi.fn(),
  } satisfies Pick<JournalLive, keyof JournalLive>;
  return {
    ...live,
    /** The server has answered. Unless the revision says otherwise, something has changed. */
    hear(change: Partial<JournalStatus> = {}): void {
      status.set({ role: 'GM', revision: `heard${++checks}`, hasNews: false, ...change });
    },
  };
}
