import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../../models/encounter-run-api.model';
import { EncounterRunService } from '../../services/encounter-run.service';
import { buildMinions, buildRun, buildRunAdversary, buildStatBlock } from '../../testing/build-fight';
import { FightState } from './fight-state';

const run = 'http://localhost:8080/api/dh/encounter-runs/5';
const wolf = buildStatBlock({ id: 10, name: 'Wolf' });
const row = (id: number, overrides: Partial<EncounterRunAdversaryResponse> = {}) =>
  buildRunAdversary({ id, adversaryId: 10, adversary: wolf, ...overrides });
const fight5 = (...adversaries: EncounterRunAdversaryResponse[]): EncounterRunResponse => buildRun({ adversaries });

describe('adversaries joining and leaving a fight', () => {
  let http: HttpTestingController;
  let fight: FightState;

  const adds = () => http.expectOne({ method: 'POST', url: `${run}/adversaries` });
  const loads = () => http.expectOne({ method: 'GET', url: run });
  const removal = (id: number) => http.expectOne({ method: 'DELETE', url: `${run}/adversaries/${id}` });
  const save = (id: number) => http.expectOne({ method: 'PATCH', url: `${run}/adversaries/${id}` });
  const fail = (request: TestRequest, status = 500) => request.flush('no', { status, statusText: 'Refused' });
  const unreachable = (request: TestRequest) => request.error(new ProgressEvent('error'));
  const ids = () => fight.run()!.adversaries.map(({ id }) => id);
  const problems = () => fight.rosterChanges.problems().map(({ message }) => message);
  const add = (count = 1, actsNow = false) => fight.add({ id: 10, name: 'Wolf' }, count, actsNow);

  function open(...adversaries: EncounterRunAdversaryResponse[]): void {
    fight.load();
    loads().flush(fight5(...adversaries));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fight = new FightState(5, TestBed.inject(EncounterRunService), () => true);
  });

  afterEach(() => http.verify());

  describe('adding', () => {
    it('shows nothing before the server has it, then knows who is new', () => {
      open(row(1));

      add();
      expect(ids()).toEqual([1]);
      expect(fight.hasUnsavedChanges()).toBe(true);
      const request = adds();
      expect(request.request.body).toEqual({ adversaryId: 10, count: 1 });
      request.flush(fight5(row(1), row(2)));

      expect(ids()).toEqual([1, 2]);
      expect(fight.newestId).toBe(2);
      expect(fight.hasUnsavedChanges()).toBe(false);
      expect(problems()).toEqual([]);
    });

    it('counts every press, and sends them one after the other', () => {
      open(row(1));

      add();
      add();
      add();
      adds().flush(fight5(row(1), row(2)));
      adds().flush(fight5(row(1), row(2), row(3)));
      expect(fight.rosterChanges.all()).toHaveLength(1);
      adds().flush(fight5(row(1), row(2), row(3), row(4)));

      expect(ids()).toEqual([1, 2, 3, 4]);
      expect(fight.rosterChanges.all()).toEqual([]);
    });

    it('loads the fight when the answer is lost, and says nothing if it is there', () => {
      open(row(1));

      add();
      unreachable(adds());
      loads().flush(fight5(row(1), row(2)));

      expect(ids()).toEqual([1, 2]);
      expect(problems()).toEqual([]);
    });

    it('says that it was not added, and does not send it again', () => {
      open(row(1));

      add();
      fail(adds());
      loads().flush(fight5(row(1)));

      expect(problems()).toEqual(['Wolf was not added.']);
    });

    it('does not send the ones waiting behind one that fails', () => {
      open(row(1));

      add();
      add();
      add();
      adds().flush(fight5(row(1), row(2)));
      fail(adds());
      loads().flush(fight5(row(1), row(2)));

      expect(problems()).toEqual(['2 × Wolf were not added.']);
      fight.rosterChanges.drop(fight.rosterChanges.problems()[0].keys);
      expect(problems()).toEqual([]);
    });

    it('tells which of several arrived, when an answer is lost on the way back', () => {
      open(row(1));

      add();
      add();
      adds().flush(fight5(row(1), row(2)));
      unreachable(adds());
      loads().flush(fight5(row(1), row(2)));

      expect(problems()).toEqual(['Wolf was not added.']);
    });

    it('says that nobody knows while the server cannot be reached, and finds out on the next load', () => {
      open(row(1));

      add();
      unreachable(adds());
      unreachable(loads());
      expect(problems()).toEqual(["Couldn't reach the server, so it isn't known whether Wolf was added."]);

      fight.load();
      loads().flush(fight5(row(1), row(2)));
      expect(problems()).toEqual([]);
    });

    it('says that it was not added once a later load does not have it', () => {
      open(row(1));

      add(3);
      unreachable(adds());
      unreachable(loads());
      fight.load();
      loads().flush(fight5(row(1)));

      expect(problems()).toEqual(['3 × Wolf were not added.']);
    });

    it('marks a new row as acted if it is to act right away', () => {
      open();

      add(1, true);
      adds().flush(fight5(row(1)));
      const mark = save(1);
      expect(mark.request.body).toEqual({ spotlightsTaken: 1 });
      mark.flush(fight5(row(1, { spotlightsTaken: 1 })));
      // Noted as free, so that taking it back returns no Fear.
      expect(fight.payments.all().get(1)).toEqual([undefined]);
    });

    it('leaves a row of Minions that has not acted as it is', () => {
      const [first, second] = buildMinions(1, 2);
      open(first);

      fight.add({ id: 20, name: 'Reed Imp' }, 1, true);
      adds().flush(fight5(first, second));

      expect(fight.run()!.adversaries.every(({ spotlightsTaken }) => spotlightsTaken === 0)).toBe(true);
      expect(fight.newestId).toBe(1);
    });
  });

  describe('removing', () => {
    it('keeps the adversary on screen until the server has removed it, and asks once', () => {
      open(row(1), row(2));

      fight.remove(2);
      fight.remove(2);
      expect(ids()).toEqual([1, 2]);
      expect(fight.rosterChanges.isRemoving(2)).toBe(true);
      expect(fight.unsavedText()).toContain('removing Wolf 2');
      removal(2).flush(fight5(row(1)));

      expect(ids()).toEqual([1]);
      expect(fight.rosterChanges.all()).toEqual([]);
      expect(fight.notice()).toBeNull();
    });

    it('keeps what is unsaved for the others, and drops it for the one that leaves', () => {
      open(row(1), row(2));
      fight.change(1, () => ({ hitPointsMarked: 1 }));
      fail(save(1));
      fight.change(2, () => ({ hitPointsMarked: 2 }));
      fail(save(2));

      fight.remove(2);
      removal(2).flush(fight5(row(1)));

      expect([...fight.failedLabels().keys()]).toEqual([1]);
      expect(fight.run()!.adversaries[0].hitPointsMarked).toBe(1);
    });

    it('gives back the Fear of a spotlight that was not saved, and says so', () => {
      const setFear = vi.fn().mockReturnValue({ isDropped: () => false });
      open(row(1), row(2));
      fight.payments.counter = { fear: signal(2), fearFailed: signal(false), setFear };
      fight.change(2, () => ({ spotlightsTaken: 1 }));
      fight.payments.add(2, { cost: { resource: 'fear', amount: 1 } });
      fail(save(2));

      fight.remove(2);
      removal(2).flush(fight5(row(1)));

      expect(setFear).toHaveBeenCalledWith(3);
      expect(fight.notice()!.text).toBe('1 Fear came back, because the spotlight it paid for was not saved.');
    });

    it('finds it gone after a lost answer', () => {
      open(row(1), row(2));

      fight.remove(2);
      unreachable(removal(2));
      loads().flush(fight5(row(1)));

      expect(ids()).toEqual([1]);
      expect(problems()).toEqual([]);
    });

    it.each([
      { how: 'refused', load: (request: TestRequest) => request.flush(fight5(row(1), row(2))), says: 'Wolf 2 was not removed from the fight.' },
      { how: 'unreachable', load: unreachable, says: "Couldn't reach the server, so it isn't known whether Wolf 2 was removed." },
    ])('says so when the server is $how', ({ load, says }) => {
      open(row(1), row(2));

      fight.remove(2);
      fail(removal(2));
      load(loads());

      expect(problems()).toEqual([says]);
    });
  });
});
