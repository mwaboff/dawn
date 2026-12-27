import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalStatus } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { AnyJournalIndex } from '../journal-contents';
import { JournalLive } from '../journal-live.service';
import type { JournalStore } from '../journal-store.service';
import { FearSharing } from './fear-sharing';
import { GameTable } from './game-table.service';

const indexWith = (shared: boolean) => ({ npcs: [], fear: { value: 3, max: 12, shared } }) as unknown as AnyJournalIndex;

describe('FearSharing', () => {
  const status = signal<JournalStatus | null>(null);
  const checkSoon = vi.fn();
  const getGmIndex = vi.fn();
  let sharing: FearSharing;

  function says(revision: string): void {
    status.set({ role: 'GM', revision, hasNews: false });
    TestBed.tick();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    status.set(null);
    getGmIndex.mockReturnValue(of(indexWith(true)));
    TestBed.configureTestingModule({
      providers: [
        FearSharing, GameTable,
        { provide: JournalService, useValue: { getGmIndex } },
        { provide: JournalLive, useValue: { typedLine: signal(null), status, revision: () => status()?.revision ?? null, checkSoon } },
      ],
    });
    sharing = TestBed.inject(FearSharing);
    sharing.start(7);
    TestBed.tick();
  });

  it('is known before the Journal was opened, and follows each change', () => {
    says('r1');
    expect(sharing.isShared()).toBe(true);
    says('r1');
    expect(getGmIndex).toHaveBeenCalledTimes(1);

    getGmIndex.mockReturnValue(of(indexWith(false)));
    says('r2');
    expect(sharing.isShared()).toBe(false);
  });

  it('is loaded again with the next answer if that failed', () => {
    getGmIndex.mockReturnValueOnce(throwError(() => new Error()));
    says('r1');
    expect(checkSoon).toHaveBeenCalled();

    says('r1');
    expect(sharing.isShared()).toBe(true);
  });

  it('comes from the Journal once that is open, and stays as it was until the lists are here', () => {
    says('r1');
    const index = signal<AnyJournalIndex | null>(null);
    sharing.follow({ index } as unknown as JournalStore);
    says('r2');
    expect(sharing.isShared()).toBe(true);
    expect(getGmIndex).toHaveBeenCalledTimes(1);

    index.set(indexWith(false));
    expect(sharing.isShared()).toBe(false);
  });
});
