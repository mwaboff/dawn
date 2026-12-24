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
    spotlightsTaken: 0,
    conditions: [],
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
    fight = new FightState(5, TestBed.inject(EncounterRunService), () => true);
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

  describe('a condition', () => {
    const url = `${runsUrl}/5/adversaries/1/conditions`;
    const names = () => shown().conditions.map(({ name }) => name);

    it('shows at once, and is added by name', () => {
      open(buildRow());

      fight.setCondition(1, 'Soaked', true);
      expect(names()).toEqual(['Soaked']);

      const save = http.expectOne({ method: 'POST', url });
      expect(save.request.body).toEqual({ name: 'Soaked' });
      save.flush(buildRun([buildRow({ conditions: [{ id: 8, name: 'Soaked' }] })]));
      expect(names()).toEqual(['Soaked']);
      expect(fight.hasUnsavedChanges()).toBe(false);
    });

    it('goes away at once, also when the click to add it is still on its way', () => {
      open(buildRow());
      fight.setCondition(1, 'Soaked', true);
      const add = http.expectOne({ method: 'POST', url });

      fight.setCondition(1, 'Soaked', false);
      expect(names()).toEqual([]);

      add.flush(buildRun([buildRow({ conditions: [{ id: 8, name: 'Soaked' }] })]));
      expect(names()).toEqual([]);
      http.expectOne({ method: 'DELETE', url: `${url}/8` }).flush(buildRun([buildRow()]));
      expect(fight.hasUnsavedChanges()).toBe(false);
    });

    it('is looked up before it is removed when the answer to adding it was lost', () => {
      open(buildRow());
      fight.setCondition(1, 'Soaked', true);
      fail(http.expectOne({ method: 'POST', url }), 500);
      expect(failed()).toEqual(['Soaked']);

      fight.setCondition(1, 'Soaked', false);
      expectLoad().flush(buildRun([buildRow({ conditions: [{ id: 8, name: 'Soaked' }] })]));

      http.expectOne({ method: 'DELETE', url: `${url}/8` }).flush(buildRun([buildRow()]));
      expect(names()).toEqual([]);
      expect(failed()).toBeUndefined();
    });

    it('stays on screen when it could not be saved, and goes out again with the rest', () => {
      open(buildRow({ conditions: [{ id: 3, name: 'Hidden' }] }));
      fight.setCondition(1, 'Hidden', false);
      fail(http.expectOne({ method: 'DELETE', url: `${url}/3` }), 500);
      expect(names()).toEqual([]);
      expect(failed()).toEqual(['Hidden']);

      fight.retry(1);

      http.expectOne({ method: 'DELETE', url: `${url}/3` }).flush(buildRun([buildRow()]));
      expect(failed()).toBeUndefined();
    });

    it('is the same one in upper and lower case', () => {
      open(buildRow({ conditions: [{ id: 3, name: 'Hidden' }] }));

      fight.setCondition(1, 'hidden', true);

      expect(names()).toEqual(['Hidden']);
      http.expectOne({ method: 'POST', url }).flush(buildRun([buildRow({ conditions: [{ id: 3, name: 'Hidden' }] })]));
    });
  });

  describe('the end of a GM turn', () => {
    const spotlight = (rowId = 1) => fight.change(rowId, ({ spotlightsTaken }) => ({ spotlightsTaken: spotlightsTaken + 1 }));
    const expectEnd = () => http.expectOne({ method: 'POST', url: `${runsUrl}/5/end-gm-turn` });

    it('clears every spotlight with one request, also one that another GM set meanwhile', () => {
      open(buildRow({ spotlightsTaken: 2 }), buildRow({ id: 2 }));

      fight.endTurn();
      expect(shown().spotlightsTaken).toBe(0);

      expectEnd().flush(buildRun([buildRow(), buildRow({ id: 2 })]));
      expect(fight.hasUnsavedChanges()).toBe(false);
    });

    it('comes after the spotlights before it, and before those after it', () => {
      open(buildRow());
      spotlight();
      spotlight();
      fight.endTurn();
      spotlight();
      expect(shown().spotlightsTaken).toBe(1);

      // The second one waited, and the end made it needless.
      expectSave().flush(buildRun([buildRow({ spotlightsTaken: 1 })]));
      expect(shown().spotlightsTaken).toBe(1);
      expectEnd().flush(buildRun([buildRow()]));
      const last = expectSave();
      expect(last.request.body).toEqual({ spotlightsTaken: 1 });
      last.flush(buildRun([buildRow({ spotlightsTaken: 1 })]));
      expect(shown().spotlightsTaken).toBe(1);
    });

    it('says for whom it could not be saved, and clears those again one by one', () => {
      open(buildRow({ spotlightsTaken: 1 }), buildRow({ id: 2, spotlightsTaken: 1 }), buildRow({ id: 3 }));
      fight.endTurn();
      fail(expectEnd(), 500);
      expect([failed(1), failed(2), failed(3)]).toEqual([['Spotlight'], ['Spotlight'], undefined]);
      expect(shown().spotlightsTaken).toBe(0);

      fight.retry(1);

      const save = expectSave();
      expect(save.request.body).toEqual({ spotlightsTaken: 0 });
      save.flush(buildRun([buildRow(), buildRow({ id: 2, spotlightsTaken: 1 }), buildRow({ id: 3 })]));
      expect([failed(1), failed(2)]).toEqual([undefined, ['Spotlight']]);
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

      fight.end(mayEnd).subscribe(() => (ended = true));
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

      fight.end(() => !fight.hasFailedChanges()).subscribe();
      fail(expectSave(), 500);
      await settle();

      http.expectNone(completeUrl);
      expect(failed()).toEqual(['HP']);
      expect(fight.underway()).toBeNull();
    });

    it.each([
      { name: 'keeps what was not saved when the fight goes on', status: 'ACTIVE' as const, kept: ['HP'] },
      { name: 'gives it up when the fight has ended', status: 'COMPLETED' as const, kept: undefined },
    ])('$name', async ({ status, kept }) => {
      open(buildRow());
      markHp(3);
      fail(expectSave(), 503);

      fight.end(() => true).subscribe({ error: () => undefined });
      await settle();
      fail(http.expectOne(completeUrl), 503);
      expectLoad().flush(buildRun([buildRow()], { status }));

      expect(failed()).toEqual(kept);
      expect(shown().hitPointsMarked).toBe(kept ? 3 : 0);
    });

    it('is not known to have happened while the server cannot be reached, and is explained later', async () => {
      open(buildRow());
      fight.end(() => true).subscribe({ error: () => undefined });
      await settle();
      http.expectOne(completeUrl).error(new ProgressEvent('error'));
      expectLoad().error(new ProgressEvent('error'));
      expect(fight.unconfirmed()).toBe('ending');

      fight.load();
      expectLoad().flush(buildRun([buildRow()], { status: 'COMPLETED' }));

      expect(fight.unconfirmed()).toBeNull();
      expect(fight.notice()?.text).toBe('This fight was ended.');
    });

    it('takes back that the fight may be out of date', async () => {
      open(buildRow());
      fight.load();
      fail(expectLoad(), 500);
      expect(fight.outOfDate()).toBe(true);

      fight.end(() => true).subscribe();
      await settle();
      http.expectOne(completeUrl).flush(buildRun([buildRow()], { status: 'COMPLETED' }));

      expect(fight.outOfDate()).toBe(false);
    });

    it('is not told as news from somewhere else when the answer got lost', async () => {
      open(buildRow());
      const done = vi.fn();

      fight.end(() => true).subscribe(done);
      await settle();
      fail(http.expectOne(completeUrl), 400);
      expectLoad().flush(buildRun([buildRow()], { status: 'COMPLETED' }));

      expect(done).toHaveBeenCalled();
      expect(fight.run()!.status).toBe('COMPLETED');
      expect(fight.notice()).toBeNull();
    });

    it('goes on when nobody is watching, so the fight is up to date when it is opened again', async () => {
      open(buildRow());

      fight.end(() => true).subscribe().unsubscribe();
      await settle();
      http.expectOne(completeUrl).flush(buildRun([buildRow()], { status: 'COMPLETED' }));

      expect(fight.run()!.status).toBe('COMPLETED');
      expect(fight.underway()).toBeNull();
    });

    it('says so when a mark arrives after the end', async () => {
      open(buildRow());
      fight.end(() => true).subscribe();
      markHp(2);
      await settle();
      const [complete, mark] = [http.expectOne(completeUrl), () => expectSave()];
      complete.flush(buildRun([buildRow()], { status: 'COMPLETED' }));
      fail(mark(), 400);
      expectLoad().flush(buildRun([buildRow()], { status: 'COMPLETED' }));

      expect(shown().hitPointsMarked).toBe(0);
      expect(fight.notice()?.text).toBe('This fight has ended. What you changed after that was not saved.');
    });
  });

  describe('reopening the fight', () => {
    const reopenUrl = `${runsUrl}/5/reopen`;

    it('brings back every mark and drops the message about the end', () => {
      open(buildRow({ hitPointsMarked: 4, note: 'Limping' }));
      fight.load();
      expectLoad().flush(buildRun([buildRow({ hitPointsMarked: 4, note: 'Limping' })], { status: 'COMPLETED' }));
      expect(fight.notice()).not.toBeNull();

      fight.reopen().subscribe();
      http.expectOne(reopenUrl).flush(buildRun([buildRow({ hitPointsMarked: 4, note: 'Limping' })]));

      expect(shown()).toMatchObject({ hitPointsMarked: 4, note: 'Limping' });
      expect(fight.run()!.status).toBe('ACTIVE');
      expect(fight.notice()).toBeNull();
    });
  });

  describe('restarting the fight', () => {
    const resetUrl = `${runsUrl}/5/reset`;

    it('waits for the marks before it, then shows the new adversaries without anything left over', () => {
      open(buildRow());
      markStress(1);
      fail(expectSave(), 500);
      markHp(3);

      fight.restart().subscribe();
      http.expectNone(resetUrl);
      expectSave().flush(buildRun([buildRow({ hitPointsMarked: 3 })]));
      fight.typeNote(1, 'Typed just now');
      http.expectOne(resetUrl).flush(buildRun([buildRow({ id: 2 })]));

      expect(fight.run()!.adversaries.map(({ id }) => id)).toEqual([2]);
      expect(fight.hasUnsavedChanges()).toBe(false);
      expect(fight.notice()).toBeNull();
    });

    it('keeps everything when it fails', () => {
      open(buildRow());
      markHp(3);
      fail(expectSave(), 500);
      const onError = vi.fn();

      fight.restart().subscribe({ error: onError });
      fail(http.expectOne(resetUrl), 500);
      expectLoad().flush(buildRun([buildRow()]));

      expect(onError).toHaveBeenCalled();
      expect(shown().hitPointsMarked).toBe(3);
      expect(failed()).toEqual(['HP']);
    });

    it('is done when the answer is missing but the adversaries are new', () => {
      vi.useFakeTimers();
      open(buildRow());
      const done = vi.fn();

      fight.restart().subscribe(done);
      http.expectOne(resetUrl);
      vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
      expectLoad().flush(buildRun([buildRow({ id: 2 })]));

      expect(done).toHaveBeenCalled();
      expect(fight.notice()).toBeNull();
    });

    it('says that the fight was ended when another GM was first', () => {
      open(buildRow());
      const onError = vi.fn();

      fight.restart().subscribe({ error: onError });
      fail(http.expectOne(resetUrl), 400);
      expectLoad().flush(buildRun([buildRow()], { status: 'COMPLETED' }));

      expect(onError).toHaveBeenCalled();
      expect(fight.notice()?.text).toBe('This fight was ended somewhere else.');
    });
  });

  describe('restarting a fight that was never opened', () => {
    const resetUrl = `${runsUrl}/5/reset`;

    it('recognises that it is done, from what the list knew', () => {
      vi.useFakeTimers();
      const done = vi.fn();
      fight.restart(buildRun([buildRow()])).subscribe(done);
      http.expectOne(resetUrl);
      vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
      expectLoad().flush(buildRun([buildRow({ id: 2 })]));

      expect(done).toHaveBeenCalled();
    });

    it('says that it is not known when the server cannot be reached', () => {
      fight.restart(buildRun([buildRow()])).subscribe({ error: () => undefined });
      http.expectOne(resetUrl).error(new ProgressEvent('error'));
      expectLoad().error(new ProgressEvent('error'));

      expect(fight.unconfirmed()).toBe('restarting');
    });
  });

  describe('as a list shows it', () => {
    const listed = buildRun([buildRow({ hitPointsMarked: 1 }), buildRow({ id: 2 })]);
    const hp = (askedAt: number) => fight.latest(listed, askedAt).adversaries.map(row => row.hitPointsMarked);

    it('is what the list was told, unless the fight has heard something since', () => {
      const before = performance.now();
      expect(hp(before)).toEqual([1, 0]);
      open(buildRow({ hitPointsMarked: 4 }), buildRow({ id: 2 }));

      expect(hp(before)).toEqual([4, 0]);
      expect(hp(performance.now() + 1)).toEqual([1, 0]);
    });

    it('has the marks that are not saved yet', () => {
      open(buildRow(), buildRow({ id: 2 }));
      markHp(3, 2);
      expect(hp(performance.now() + 1)).toEqual([1, 3]);
      expectSave(2);
    });
  });

  it('gives up later what had failed when the GM agreed, and nothing that failed since', () => {
    open(buildRow());
    markHp(3);
    fail(expectSave(), 500);
    const giveUp = fight.giveUpFailedChangesLater();
    markStress(2);
    fail(expectSave(), 500);
    expect(failed()).toEqual(['HP', 'Stress']);

    giveUp();
    expect(failed()).toEqual(['Stress']);
  });

  describe('a fight that was in progress before the GM pressed Start', () => {
    const start = (row: Partial<EncounterRunAdversaryResponse>) => {
      open(buildRow(row));
      fight.checkForEarlierMarks(buildRun([buildRow(row)]));
    };

    it.each<Partial<EncounterRunAdversaryResponse>>([
      { hitPointsMarked: 1 }, { stressMarked: 1 }, { tokens: 1 }, { isDefeated: true }, { note: 'Limping' },
      { spotlightsTaken: 1 }, { conditions: [{ id: 1, name: 'Restrained' }] },
    ])('is recognised by %o', row => {
      start(row);
      expect(fight.earlierText()).toBe('This fight was already in progress, so its marks are still here.');
    });

    it('is not one without any of these', () => {
      start({});
      expect(fight.earlierText()).toBe('');
    });

    it.each([
      { how: 'ended', answer: buildRun([buildRow({ tokens: 1 })], { status: 'COMPLETED' }) },
      { how: 'restarted', answer: buildRun([buildRow({ id: 2 })]) },
    ])('has no earlier marks to speak of once it was $how somewhere else', ({ answer }) => {
      start({ tokens: 1 });
      fight.load();
      expectLoad().flush(answer);
      expect(fight.earlierText()).toBe('');
    });
  });

  describe('opening a fight', () => {
    it('says when it cannot be loaded', () => {
      fight.load();
      fail(expectLoad(), 500);

      expect(fight.loading()).toBe(false);
      expect(fight.loadFailed()).toBe(true);
    });

    it('says when it is not there any more', () => {
      fight.load();
      fail(expectLoad(), 404);

      expect(fight.loadFailed()).toBe(false);
      expect(fight.notice()?.text).toBe('This fight was deleted, or you can no longer open it.');
    });
  });

  describe('for a GM who signs out', () => {
    beforeEach(() => {
      fight.load();
      expectLoad().flush(buildRun([buildRow({ label: 'Grub' })], { encounterName: 'Mill cellar' }));
    });

    it('says which one of several copies it is about', () => {
      const guardian = { label: 'Guardian' };
      open(buildRow(guardian), buildRow({ ...guardian, id: 2, displayOrder: 1 }));
      markHp(1, 2);

      expect(fight.unsavedText()).toContain('Guardian 2 (HP)');
      fail(expectSave(2), 500);
      expect(fight.failedText()).toContain('Guardian 2 (HP)');
    });

    it('names what is typed, on its way and failed', () => {
      markHp(2);
      fail(expectSave(), 500);
      expect(fight.isSaving()).toBe(false);

      markStress(1);
      vi.useFakeTimers();
      fight.typeNote(1, 'angry');
      expect(fight.isSaving()).toBe(true);
      expect(fight.unsavedText()).toBe('Grub (HP, Stress, Note) in Mill cellar');

      fight.giveUpEverything();
      expect(fight.unsavedText()).toBe('');
      expectSave().flush(buildRun([buildRow()]));
    });

    it('sends typed notes at once', () => {
      vi.useFakeTimers();
      fight.typeNote(1, 'angry');

      fight.saveNotes();

      expect(expectSave().request.body).toEqual({ note: 'angry' });
    });

    it('is saving until an end has its answer', () => {
      fight.end(() => true).subscribe();
      expect(fight.isSaving()).toBe(true);

      http.expectOne(`${runsUrl}/5/complete`).flush(buildRun([buildRow()], { status: 'COMPLETED' }));
      expect(fight.isSaving()).toBe(false);
    });
  });
});
