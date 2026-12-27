import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { GmJournalShown, JournalStatus, JournalTableNote } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { JournalLive } from '../journal-live.service';
import { GameTable } from './game-table.service';

const note = (pageId: string, since = '1'): JournalTableNote => ({ pageId, kind: 'PERSON', title: `Title of ${pageId}`, since });

describe('GameTable', () => {
  const status = signal<JournalStatus | null>(null);
  const user = signal<{ id: number } | null>({ id: 3 });
  const checkSoon = vi.fn();
  const journal = { showOnTable: vi.fn(), clearTable: vi.fn(), getStatus: vi.fn() };
  let table: GameTable;

  function says(revision: string, shown?: JournalTableNote): void {
    status.set({ role: 'GM', revision, hasNews: false, table: shown });
    TestBed.tick();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    status.set(null);
    user.set({ id: 3 });
    TestBed.configureTestingModule({
      providers: [
        GameTable,
        { provide: AuthService, useValue: { user } },
        { provide: JournalService, useValue: journal },
        { provide: JournalLive, useValue: { typedLine: signal(null), status, revision: () => status()?.revision ?? null, checkSoon } },
      ],
    });
    table = TestBed.inject(GameTable);
    TestBed.tick();
  });

  it('follows the server', () => {
    says('r1', note('silas'));
    expect(table.shown()?.pageId).toBe('silas');

    says('r2');
    expect(table.shown()).toBeNull();
  });

  it('goes by the GM\'s own change, not by a status that was asked for before it', () => {
    says('r1', note('silas'));
    journal.clearTable.mockReturnValue(of(undefined));
    table.stop(7);
    expect(table.shown()).toBeNull();

    says('r1', note('silas'));
    expect(table.shown()).toBeNull();
    says('r1', note('silas'));
    expect(table.shown()).toEqual(note('silas'));
  });

  it('sends "Stop" after a "Show" that is still on its way', () => {
    const answer = new Subject<GmJournalShown>();
    journal.showOnTable.mockReturnValue(answer);
    journal.clearTable.mockReturnValue(of(undefined));
    table.show(7, { pageId: 'silas', share: false }).subscribe();
    expect(table.showing()).toBe('silas');
    table.stop(7);
    expect(table.isStopping()).toBe(true);

    answer.next({ table: note('silas') } as GmJournalShown);
    answer.complete();
    expect(table.showing()).toBeNull();
    expect(table.isStopping()).toBe(false);
    expect(table.shown()).toBeNull();
  });

  it('says that it could not stop as long as the same thing is on the table', () => {
    says('r1', note('silas'));
    journal.clearTable.mockReturnValue(throwError(() => new Error()));
    journal.getStatus.mockReturnValue(of({ table: note('silas') }));
    const answered = vi.fn();
    table.stop(7, answered);
    expect(answered).toHaveBeenCalledWith(false);
    expect(table.stopProblem()).toBe('failed');

    says('r2', note('inn', '2'));
    expect(table.stopProblem()).toBeNull();
  });

  it('believes the server if only the answer to "Stop" was lost', () => {
    says('r1', note('silas'));
    journal.clearTable.mockReturnValue(throwError(() => new Error()));
    journal.getStatus.mockReturnValue(of({}));
    const answered = vi.fn();
    table.stop(7, answered);

    expect(answered.mock.calls).toEqual([[true]]);
    expect(table.shown()).toBeNull();
    expect(table.stopProblem()).toBeNull();
  });

  it('says that it is not known without any answer, until there is one', () => {
    says('r1', note('silas'));
    journal.clearTable.mockReturnValue(throwError(() => new Error()));
    const status$ = new Subject<JournalStatus>();
    journal.getStatus.mockReturnValue(status$);
    const answered = vi.fn();
    table.stop(7, answered);
    expect(answered).not.toHaveBeenCalled();
    expect(table.isStopping()).toBe(true);

    status$.error(new Error());
    expect(answered.mock.calls).toEqual([[null]]);
    expect(table.isStopping()).toBe(false);
    expect(table.stopProblem()).toBe('notKnown');
    says('r2', note('silas'));
    expect(table.stopProblem()).toBe('failed');
  });

  it('leaves it to the next status if the server can not be asked either', () => {
    says('r1', note('silas'));
    journal.getStatus.mockReturnValue(throwError(() => new Error()));
    table.check(7).subscribe({ error: () => undefined });

    expect(table.shown()).toEqual(note('silas'));
    expect(checkSoon).toHaveBeenCalled();
  });

  it('is empty once not everyone has the page any more', () => {
    says('r1', note('silas'));
    table.onAudiences([{ type: 'PAGE', id: 'inn', audience: { kind: 'GM' } }, { type: 'PAGE', id: 'silas', audience: { kind: 'ALL' } }]);
    expect(table.shown()).not.toBeNull();

    table.onAudiences([{ type: 'PAGE', id: 'silas', audience: { kind: 'SOME', userIds: [8] } }]);
    expect(table.shown()).toBeNull();
  });
});
