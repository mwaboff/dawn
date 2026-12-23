import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';

import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../../models/encounter-run-api.model';
import { FightState } from './fight-state';

const runsUrl = 'http://localhost:8080/api/dh/encounter-runs';

function buildRow(overrides: Partial<EncounterRunAdversaryResponse> = {}): EncounterRunAdversaryResponse {
  return {
    id: 1,
    adversaryId: 10,
    hitPointsMarked: 0,
    hitPointMax: 6,
    stressMarked: 0,
    stressMax: 3,
    tokens: 0,
    isDefeated: false,
    displayOrder: 0,
    ...overrides,
  };
}

function buildRun(rows: EncounterRunAdversaryResponse[], overrides: Partial<EncounterRunResponse> = {}): EncounterRunResponse {
  return {
    id: 5,
    encounterId: 1,
    startedById: 1,
    status: 'ACTIVE',
    startedAt: '2026-01-01T00:00:00Z',
    adversaries: rows,
    createdAt: '2026-01-01T00:00:00Z',
    lastModifiedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('FightState', () => {
  let http: HttpTestingController;
  let fight: FightState;

  let view: EnvironmentInjector;

  /** Closes the view and opens another one. The queue behind them is shared, as in the app. */
  function visit(): FightState {
    view?.destroy();
    view = createEnvironmentInjector([FightState], TestBed.inject(EnvironmentInjector));
    return view.get(FightState);
  }
  const expectLoad = (runId = 5) => http.expectOne({ method: 'GET', url: `${runsUrl}/${runId}` });
  const expectSave = (rowId = 1) => http.expectOne({ method: 'PATCH', url: `${runsUrl}/5/adversaries/${rowId}` });
  const fail = (request: TestRequest, status: number) => request.flush('no', { status, statusText: 'Refused' });
  const shown = (rowId = 1) => fight.run()!.adversaries.find(row => row.id === rowId)!;
  const markHp = (value: number, rowId = 1) => fight.change(rowId, 'hp', () => ({ hitPointsMarked: value }));
  const markStress = (value: number, rowId = 1) => fight.change(rowId, 'stress', () => ({ stressMarked: value }));
  const typeNote = (note: string, rowId = 1) => fight.change(rowId, 'note', () => ({ note }));

  function open(...rows: EncounterRunAdversaryResponse[]): void {
    fight.open(5);
    expectLoad().flush(buildRun(rows));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fight = visit();
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  describe('changes', () => {
    it('keeps every mark of fast clicks on screen and sends them in order', () => {
      open(buildRow());

      markHp(2);
      markHp(5);
      markStress(1);
      expect(shown()).toMatchObject({ hitPointsMarked: 5, stressMarked: 1 });

      const first = expectSave();
      expect(first.request.body).toEqual({ hitPointsMarked: 2, isDefeated: false });
      first.flush(buildRun([buildRow({ hitPointsMarked: 2 })]));
      expect(shown()).toMatchObject({ hitPointsMarked: 5, stressMarked: 1 });

      const second = expectSave();
      expect(second.request.body).toEqual({ hitPointsMarked: 5, isDefeated: false });
      second.flush(buildRun([buildRow({ hitPointsMarked: 5 })]));
      expect(shown()).toMatchObject({ hitPointsMarked: 5, stressMarked: 1 });

      const third = expectSave();
      expect(third.request.body).toEqual({ stressMarked: 1 });
      third.flush(buildRun([buildRow({ hitPointsMarked: 5, stressMarked: 1 })]));
      expect(shown()).toMatchObject({ hitPointsMarked: 5, stressMarked: 1 });
    });

    it('sends only the last of several changes that were waiting', () => {
      open(buildRow());

      for (let click = 0; click < 6; click++) fight.change(1, 'tokens', ({ tokens }) => ({ tokens: tokens + 1 }));

      expect(shown().tokens).toBe(6);
      expectSave().flush(buildRun([buildRow({ tokens: 1 })]));
      const last = expectSave();
      expect(last.request.body).toEqual({ tokens: 6 });
      last.flush(buildRun([buildRow({ tokens: 6 })]));
      expect(shown().tokens).toBe(6);
    });

    it('shows what an answer says about the other adversaries', () => {
      open(buildRow(), buildRow({ id: 2 }));

      markHp(1);
      expectSave().flush(buildRun([buildRow({ hitPointsMarked: 1 }), buildRow({ id: 2, stressMarked: 2 })]));

      expect(shown(2).stressMarked).toBe(2);
    });

    it('knows whether anything is unsaved', () => {
      open(buildRow());
      expect(fight.hasUnsavedChanges()).toBe(false);

      markHp(1);
      expect(fight.hasUnsavedChanges()).toBe(true);

      expectSave().flush(buildRun([buildRow({ hitPointsMarked: 1 })]));
      expect(fight.hasUnsavedChanges()).toBe(false);
    });
  });

  describe('a save that fails', () => {
    it('stays on screen, also after answers that carry the old value', () => {
      open(buildRow(), buildRow({ id: 2 }));

      typeNote('The door is trapped');
      fail(expectSave(), 500);
      expect(fight.failedLabel(1)).toBe('Note');

      markStress(1, 2);
      expectSave(2).flush(buildRun([buildRow({ note: '' }), buildRow({ id: 2, stressMarked: 1 })]));

      expect(shown().note).toBe('The door is trapped');
      expect(fight.failedLabel(1)).toBe('Note');
      expect(fight.failedLabel(2)).toBeNull();
    });

    it('goes out again with everything that failed on that adversary', () => {
      open(buildRow());
      markHp(3);
      markStress(2);
      fail(expectSave(), 500);
      fail(expectSave(), 500);
      expect(fight.failedLabel(1)).toBe('HP and Defeated, Stress');

      fight.retry(1);

      expect(fight.failedLabel(1)).toBeNull();
      expectSave().flush(buildRun([buildRow({ hitPointsMarked: 3 })]));
      const second = expectSave();
      expect(second.request.body).toEqual({ stressMarked: 2 });
      second.flush(buildRun([buildRow({ hitPointsMarked: 3, stressMarked: 2 })]));
      expect(shown()).toMatchObject({ hitPointsMarked: 3, stressMarked: 2 });
    });

    it('loads the fight again after a missing answer and keeps the change', () => {
      vi.useFakeTimers();
      open(buildRow(), buildRow({ id: 2 }));

      markHp(3);
      expectSave();
      vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
      expectLoad().flush(buildRun([buildRow(), buildRow({ id: 2, hitPointsMarked: 1 })]));

      expect(shown().hitPointsMarked).toBe(3);
      expect(shown(2).hitPointsMarked).toBe(1);
      expect(fight.failedLabel(1)).toBe('HP and Defeated');
    });
  });

  describe('coming back to the page', () => {
    const comeBack = () => {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
    };

    it("shows another GM's marks and keeps the ones not saved yet", () => {
      open(buildRow(), buildRow({ id: 2 }));
      markHp(2);
      const save = expectSave();

      comeBack();
      markStress(1);
      save.flush(buildRun([buildRow({ hitPointsMarked: 2 }), buildRow({ id: 2 })]));
      expectLoad().flush(buildRun([buildRow({ hitPointsMarked: 2 }), buildRow({ id: 2, hitPointsMarked: 4 })]));

      expect(shown()).toMatchObject({ hitPointsMarked: 2, stressMarked: 1 });
      expect(shown(2).hitPointsMarked).toBe(4);
      expectSave().flush(buildRun([buildRow({ hitPointsMarked: 2, stressMarked: 1 }), buildRow({ id: 2 })]));
    });

    it('keeps the fight and says so when it cannot be loaded again', () => {
      open(buildRow({ hitPointsMarked: 1 }));

      comeBack();
      fail(expectLoad(), 500);

      expect(shown().hitPointsMarked).toBe(1);
      expect(fight.outOfDate()).toBe(true);

      fight.load();
      expectLoad().flush(buildRun([buildRow({ hitPointsMarked: 1 })]));
      expect(fight.outOfDate()).toBe(false);
    });
  });

  describe('a fight that another GM changed as a whole', () => {
    it('takes back the refused marks when it was ended, and keeps a typed note', () => {
      open(buildRow({ hitPointsMarked: 1 }));
      markHp(4);
      markStress(2);
      typeNote('Typed late');

      fail(expectSave(), 400);
      fail(expectSave(), 400);
      fail(expectSave(), 400);
      expectLoad().flush(buildRun([buildRow({ hitPointsMarked: 1 })], { status: 'COMPLETED' }));

      expect(shown()).toMatchObject({ hitPointsMarked: 1, stressMarked: 0, note: 'Typed late' });
      expect(fight.failedLabel(1)).toBe('Note');
      expect(fight.notice()?.text).toBe('This fight was ended somewhere else. What you changed after that was not saved.');
    });

    it('does not send marks that were still waiting when it turns out to have ended', () => {
      open(buildRow());
      fight.load();
      const load = expectLoad();
      markHp(4);

      load.flush(buildRun([buildRow()], { status: 'COMPLETED' }));

      http.expectNone({ method: 'PATCH' });
      expect(shown().hitPointsMarked).toBe(0);
    });

    it('shows the new adversaries when it was restarted, and hands back a note that was not saved', () => {
      open(buildRow({ id: 1, label: 'Grub', hitPointsMarked: 2 }));
      typeNote('Typed late');

      fail(expectSave(), 404);
      expectLoad().flush(buildRun([buildRow({ id: 31 })]));

      expect(fight.run()?.adversaries).toEqual([buildRow({ id: 31 })]);
      expect(fight.notice()?.text).toBe('This fight was restarted somewhere else. What you changed after that was not saved.');
      expect(fight.notice()?.unsavedNotes).toMatchObject([{ label: 'Grub', note: 'Typed late' }]);
      expect(fight.hasUnsavedChanges()).toBe(false);
    });

    it('does not claim anything was lost when nothing was', () => {
      open(buildRow());

      fight.load();
      expectLoad().flush(buildRun([buildRow()], { status: 'COMPLETED' }));

      expect(fight.notice()?.text).toBe('This fight was ended somewhere else.');
    });

    it.each([403, 404])('takes the fight off the screen when loading it again is refused with %i', status => {
      open(buildRow());
      markHp(1);

      fail(expectSave(), status);
      fail(expectLoad(), status);

      expect(fight.run()).toBeNull();
      expect(fight.notice()?.text).toBe('This fight was deleted, or you can no longer open it.');
    });

    it('keeps the change as failed when the fight is still the same', () => {
      open(buildRow());
      markHp(1);

      fail(expectSave(), 400);
      expectLoad().flush(buildRun([buildRow()]));

      expect(shown().hitPointsMarked).toBe(1);
      expect(fight.failedLabel(1)).toBe('HP and Defeated');
      expect(fight.notice()).toBeNull();
    });
  });

  describe('opening a fight', () => {
    it('waits for the saves of the visit before', () => {
      open(buildRow());
      markHp(3);
      const save = expectSave();

      fight = visit();
      fight.open(5);
      http.expectNone({ method: 'GET' });
      save.flush(buildRun([buildRow({ hitPointsMarked: 3 })]));
      expectLoad().flush(buildRun([buildRow({ hitPointsMarked: 3 })]));

      expect(shown().hitPointsMarked).toBe(3);
    });

    it('follows the server for a value that failed on the visit before', () => {
      open(buildRow());
      markHp(3);
      fail(expectSave(), 500);

      fight = visit();
      open(buildRow());
      fight.load();
      expectLoad().flush(buildRun([buildRow({ hitPointsMarked: 5 })]));

      expect(shown().hitPointsMarked).toBe(5);
    });

    it('is not replaced by the fight that was left, when a save for that one is refused', () => {
      open(buildRow());
      markHp(3);

      fight = visit();
      fight.open(6);
      fail(expectSave(), 400);
      expectLoad(6).flush(buildRun([buildRow({ id: 9 })], { id: 6 }));

      expect(fight.run()?.id).toBe(6);
    });

    it('ignores an answer about the fight shown before', () => {
      open(buildRow());
      markHp(3);
      const save = expectSave();

      fight.open(6);
      save.flush(buildRun([buildRow({ hitPointsMarked: 3 })]));
      expect(fight.run()).toBeNull();

      expectLoad(6).flush(buildRun([buildRow({ id: 9 })], { id: 6 }));
      expect(fight.run()?.id).toBe(6);
    });

    it('says when it cannot be loaded', () => {
      fight.open(5);
      fail(expectLoad(), 500);

      expect(fight.loading()).toBe(false);
      expect(fight.loadFailed()).toBe(true);
    });
  });
});
