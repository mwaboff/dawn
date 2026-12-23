import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';

import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../../models/encounter-run-api.model';
import { EncounterRunService } from '../../services/encounter-run.service';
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

  const expectLoad = () => http.expectOne({ method: 'GET', url: `${runsUrl}/5` });
  const expectSave = (rowId = 1) => http.expectOne({ method: 'PATCH', url: `${runsUrl}/5/adversaries/${rowId}` });
  const fail = (request: TestRequest, status: number) => request.flush('no', { status, statusText: 'Refused' });
  const shown = (rowId = 1) => fight.run()!.adversaries.find(row => row.id === rowId)!;
  const markHp = (value: number, rowId = 1) => fight.change(rowId, () => ({ hitPointsMarked: value }));
  const markStress = (value: number, rowId = 1) => fight.change(rowId, () => ({ stressMarked: value }));
  const writeNote = (note: string) => {
    fight.typeNote(1, note);
    fight.saveNote(1);
  };
  const failed = (rowId = 1) => fight.failedLabels().get(rowId);

  function open(...rows: EncounterRunAdversaryResponse[]): void {
    fight.load();
    expectLoad().flush(buildRun(rows));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fight = new FightState(5, TestBed.inject(EncounterRunService));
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
      expect(first.request.body).toEqual({ hitPointsMarked: 2 });
      first.flush(buildRun([buildRow({ hitPointsMarked: 2 })]));
      expect(shown()).toMatchObject({ hitPointsMarked: 5, stressMarked: 1 });

      const second = expectSave();
      expect(second.request.body).toEqual({ hitPointsMarked: 5 });
      second.flush(buildRun([buildRow({ hitPointsMarked: 5 })]));
      expect(shown()).toMatchObject({ hitPointsMarked: 5, stressMarked: 1 });

      const third = expectSave();
      expect(third.request.body).toEqual({ stressMarked: 1 });
      third.flush(buildRun([buildRow({ hitPointsMarked: 5, stressMarked: 1 })]));
      expect(shown()).toMatchObject({ hitPointsMarked: 5, stressMarked: 1 });
    });

    it('sends only the last of several changes that were waiting', () => {
      open(buildRow());

      for (let click = 0; click < 6; click++) fight.change(1, ({ tokens }) => ({ tokens: tokens + 1 }));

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

      writeNote('The door is trapped');
      fail(expectSave(), 500);
      expect(failed()).toEqual(['Note']);

      markStress(1, 2);
      expectSave(2).flush(buildRun([buildRow({ note: '' }), buildRow({ id: 2, stressMarked: 1 })]));

      expect(shown().note).toBe('The door is trapped');
      expect(failed()).toEqual(['Note']);
      expect(failed(2)).toBeUndefined();
    });

    it('goes out again with everything that failed on that adversary', () => {
      open(buildRow());
      markHp(3);
      markStress(2);
      fail(expectSave(), 500);
      fail(expectSave(), 500);
      expect(failed()).toEqual(['HP', 'Stress']);

      fight.retry(1);

      expect(failed()).toBeUndefined();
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
      expect(failed()).toEqual(['HP']);
    });
  });

  describe('one value', () => {
    it('is saved without the others, which may be out of date here', () => {
      open(buildRow());

      fight.change(1, () => ({ isDefeated: true }));

      const save = expectSave();
      expect(save.request.body).toEqual({ isDefeated: true });
      save.flush(buildRun([buildRow({ isDefeated: true, hitPointsMarked: 5 })]));
      expect(shown()).toMatchObject({ isDefeated: true, hitPointsMarked: 5 });
    });

    it('is not sent when the change leaves it as it was', () => {
      open(buildRow());

      fight.change(1, () => ({ hitPointsMarked: 2, isDefeated: false }));

      const save = expectSave();
      expect(save.request.body).toEqual({ hitPointsMarked: 2 });
      save.flush(buildRun([buildRow({ hitPointsMarked: 2, isDefeated: true })]));
      expect(shown().isDefeated).toBe(true);
    });
  });

  describe('a note', () => {
    it('is unsaved from the first key and is saved once, after a pause', () => {
      vi.useFakeTimers();
      open(buildRow());

      fight.typeNote(1, 'T');
      expect(fight.hasUnsavedChanges()).toBe(true);
      vi.advanceTimersByTime(400);
      fight.typeNote(1, 'Trap');
      vi.advanceTimersByTime(400);
      http.expectNone({ method: 'PATCH' });

      vi.advanceTimersByTime(100);
      const save = expectSave();
      expect(save.request.body).toEqual({ note: 'Trap' });
      save.flush(buildRun([buildRow({ note: 'Trap' })]));
      expect(fight.hasUnsavedChanges()).toBe(false);
    });

    it('that is being typed is not replaced by an answer', () => {
      vi.useFakeTimers();
      open(buildRow());
      fight.typeNote(1, 'Trap');
      markStress(1);

      expectSave().flush(buildRun([buildRow({ stressMarked: 1, note: 'From the other GM' })]));

      expect(shown().note).toBe('Trap');
    });

    it('that is being typed is handed back when a restart removes its adversary', () => {
      vi.useFakeTimers();
      open(buildRow({ label: 'Grub' }));
      fight.typeNote(1, 'Eight words');

      fight.load();
      expectLoad().flush(buildRun([buildRow({ id: 31 })]));
      vi.advanceTimersByTime(1000);

      expect(fight.notice()).toEqual({
        text: 'This fight was restarted somewhere else. What you changed after that was not saved.',
        unsavedNotes: [{ name: 'Grub', note: 'Eight words' }],
      });
      http.expectNone({ method: 'PATCH' });
    });
  });

  describe('loading again', () => {
    it('keeps the fight and says so when it cannot be loaded again', () => {
      open(buildRow({ hitPointsMarked: 1 }));

      fight.load();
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
      writeNote('Typed late');

      fail(expectSave(), 400);
      fail(expectSave(), 400);
      fail(expectSave(), 400);
      expectLoad().flush(buildRun([buildRow({ hitPointsMarked: 1 })], { status: 'COMPLETED' }));

      expect(shown()).toMatchObject({ hitPointsMarked: 1, stressMarked: 0, note: 'Typed late' });
      expect(failed()).toEqual(['Note']);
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
      writeNote('Typed late');

      fail(expectSave(), 404);
      expectLoad().flush(buildRun([buildRow({ id: 31 })]));

      expect(fight.run()?.adversaries).toEqual([buildRow({ id: 31 })]);
      expect(fight.notice()?.text).toBe('This fight was restarted somewhere else. What you changed after that was not saved.');
      expect(fight.notice()?.unsavedNotes).toEqual([{ name: 'Grub', note: 'Typed late' }]);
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
      expect(fight.notice()?.text).toBe(
        'This fight was deleted, or you can no longer open it. What you changed after that was not saved.',
      );
    });

    it('keeps the change as failed when the fight is still the same', () => {
      open(buildRow());
      markHp(1);

      fail(expectSave(), 400);
      expectLoad().flush(buildRun([buildRow()]));

      expect(shown().hitPointsMarked).toBe(1);
      expect(failed()).toEqual(['HP']);
      expect(fight.notice()).toBeNull();
    });
  });

  describe('what an answer clears', () => {
    it('drops a failed change that the server turns out to have', () => {
      open(buildRow());
      markHp(3);
      fail(expectSave(), 500);

      fight.load();
      expectLoad().flush(buildRun([buildRow({ hitPointsMarked: 3 })]));

      expect(fight.hasUnsavedChanges()).toBe(false);
    });

    it('drops the message about the end when the fight was reopened', () => {
      open(buildRow());
      fight.load();
      expectLoad().flush(buildRun([buildRow()], { status: 'COMPLETED' }));

      fight.load();
      expectLoad().flush(buildRun([buildRow()]));

      expect(fight.notice()).toBeNull();
    });

    it('says that the GM is signed out until something works again', () => {
      open(buildRow());
      markHp(3);
      fail(expectSave(), 401);
      expect(fight.signedOut()).toBe(true);

      fight.retry(1);
      expectSave().flush(buildRun([buildRow({ hitPointsMarked: 3 })]));
      expect(fight.signedOut()).toBe(false);
    });
  });

  describe('giving up', () => {
    it("shows the server's values again and keeps what is still being saved", () => {
      open(buildRow({ hitPointsMarked: 1 }));
      markHp(4);
      fail(expectSave(), 500);
      markStress(2);

      fight.giveUpFailedChanges();

      expect(shown()).toMatchObject({ hitPointsMarked: 1, stressMarked: 2 });
      expect(fight.hasFailedChanges()).toBe(false);
      expectSave().flush(buildRun([buildRow({ hitPointsMarked: 1, stressMarked: 2 })]));
    });

    it('does not count a change as failed when a newer one is on its way', () => {
      open(buildRow());
      markHp(4);
      markHp(5);

      fail(expectSave(), 500);
      expect(fight.hasFailedChanges()).toBe(false);

      expectSave().flush(buildRun([buildRow({ hitPointsMarked: 5 })]));
      expect(shown().hitPointsMarked).toBe(5);
    });
  });

  describe('ending the fight', () => {
    const settle = () => new Promise(resolve => setTimeout(resolve));
    const completeUrl = `${runsUrl}/5/complete`;

    it('waits for the marks and the note before it, and asks only then', async () => {
      open(buildRow());
      markHp(3);
      fight.typeNote(1, 'Last words');
      const mayEnd = vi.fn(() => !fight.hasFailedChanges());
      let ended = false;

      fight.complete(mayEnd).subscribe(() => (ended = true));
      expectSave().flush(buildRun([buildRow({ hitPointsMarked: 3 })]));
      await settle();
      expect(mayEnd).not.toHaveBeenCalled();

      expectSave().flush(buildRun([buildRow({ hitPointsMarked: 3, note: 'Last words' })]));
      await settle();
      http.expectOne(completeUrl).flush(buildRun([buildRow({ hitPointsMarked: 3 })], { status: 'COMPLETED' }));

      expect(ended).toBe(true);
      expect(fight.notice()).toBeNull();
    });

    it('does not happen when the GM would rather stay', async () => {
      open(buildRow());
      markHp(3);

      fight.complete(() => !fight.hasFailedChanges()).subscribe();
      fail(expectSave(), 500);
      await settle();

      http.expectNone(completeUrl);
      expect(failed()).toEqual(['HP']);
    });
  });

  describe('opening a fight', () => {
    it('says when it cannot be loaded', () => {
      fight.load();
      fail(expectLoad(), 500);

      expect(fight.loading()).toBe(false);
      expect(fight.loadFailed()).toBe(true);
    });
  });
});
