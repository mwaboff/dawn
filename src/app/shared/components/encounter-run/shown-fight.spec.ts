import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../../models/encounter-run-api.model';
import { EncounterRunService } from '../../services/encounter-run.service';
import { buildMinions, buildRun, buildRunAdversary } from '../../testing/build-fight';
import { FightState } from './fight-state';
import { ShownFight } from './shown-fight';

const runUrl = 'http://localhost:8080/api/dh/encounter-runs/5';

describe('ShownFight', () => {
  let http: HttpTestingController;
  let fight: FightState;
  let shown: ShownFight;

  const row = (id: number) => fight.run()!.adversaries.find(row => row.id === id)!;
  const entry = (id: number) => shown.entries().find(entry => entry.id === id)!;

  function load(adversaries: EncounterRunAdversaryResponse[], overrides: Partial<EncounterRunResponse> = {}): void {
    fight.load();
    http.expectOne(runUrl).flush(buildRun({ adversaries, ...overrides }));
  }

  /** Answers every save, also those that wait for it, and returns what was sent. */
  function saveAll(status = 200): [number, unknown][] {
    const sent: [number, unknown][] = [];
    for (let open = nextSaves(); open.length > 0; open = nextSaves()) {
      for (const { request, flush } of open) {
        sent.push([Number(request.url.split('/').at(-1)), request.body]);
        flush(status);
      }
    }
    return sent;
  }

  function nextSaves() {
    return http.match(({ method }) => method === 'PATCH').map(test => ({
      request: test.request,
      flush: (status: number) => status === 200 ? test.flush(fight.run()!) : test.flush('no', { status, statusText: 'Refused' }),
    }));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fight = new FightState(5, TestBed.inject(EncounterRunService), () => true);
    shown = new ShownFight(signal(fight));
  });

  afterEach(() => http.verify());

  describe('the open stat block', () => {
    it('is the first adversary until the GM opens another', () => {
      load([buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1 })]);
      expect(shown.openId()).toBe(1);

      shown.open(2);
      expect(shown.openId()).toBe(2);
    });

    it('stays open when a click defeats it, and nothing moves', () => {
      load([buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1 })]);
      shown.open(2);

      shown.markHp(entry(2), 3);
      shown.markHp(entry(1), 3);

      expect(shown.openId()).toBe(2);
      expect(shown.ids()).toEqual([1, 2]);
      saveAll();
    });

    it('is the first again when a restart replaced the adversaries', () => {
      load([buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1 })]);
      shown.open(2);
      load([buildRunAdversary({ id: 8 }), buildRunAdversary({ id: 9, displayOrder: 1 })]);

      expect(shown.openId()).toBe(8);
    });
  });

  describe('a stat block that is kept open', () => {
    const three = [1, 2, 3].map(id => buildRunAdversary({ id, displayOrder: id }));

    it('stays on its side while others open on the other', () => {
      load(three);
      shown.toggleKept(1);
      expect(shown.shownIds()).toEqual([1]);

      shown.open(2);
      shown.open(3);
      expect(shown.shownIds()).toEqual([1, 3]);

      shown.toggleKept(3);
      shown.open(2);
      expect(shown.shownIds()).toEqual([2, 3]);
    });

    it('leaves the last other one beside it when the GM opens it itself', () => {
      load(three);
      shown.open(2);
      shown.toggleKept(2);
      shown.open(3);
      shown.open(2);

      expect(shown.openId()).toBe(2);
      expect(shown.shownIds()).toEqual([2, 3]);
    });

    it('goes when it is no longer kept, or was replaced by a restart', () => {
      load(three);
      shown.toggleKept(1);
      shown.open(2);
      shown.toggleKept(1);
      expect(shown.shownIds()).toEqual([2]);

      shown.toggleKept(1);
      load([buildRunAdversary({ id: 8 })]);
      expect(shown.shownIds()).toEqual([8]);
    });
  });

  describe('marking HP', () => {
    it.each([
      { name: 'defeats with the last circle', marked: 2, defeated: false, to: 3, sent: [{ hitPointsMarked: 3 }, { isDefeated: true }] },
      { name: 'brings back with the same click', marked: 3, defeated: true, to: 2, sent: [{ hitPointsMarked: 2 }, { isDefeated: false }] },
      { name: 'leaves one that fled out of the fight', marked: 1, defeated: true, to: 2, sent: [{ hitPointsMarked: 2 }] },
    ])('$name', ({ marked, defeated, to, sent }) => {
      load([buildRunAdversary({ hitPointsMarked: marked, isDefeated: defeated })]);

      shown.markHp(entry(1), to);

      expect(saveAll()).toEqual(sent.map(body => [1, body]));
    });

    it('says the result out loud, with the number of a copy', () => {
      load([buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1 })]);

      shown.markHp(entry(2), 3);

      expect(shown.announcement()).toBe('Marsh Warden 2 marked 3 of 3 HP. Defeated.');
      saveAll();
    });
  });

  describe('Minions of a kind', () => {
    const defeated = () => fight.run()!.adversaries.filter(({ isDefeated }) => isDefeated).map(({ id }) => id);

    it('are defeated from the first on, and brought back from the last on', () => {
      load(buildMinions(1, 2, 3, 4));

      shown.markHp(entry(1), 3);
      expect(defeated()).toEqual([1, 2, 3]);
      expect(shown.announcement()).toBe('Reed Imp: 1 of 4 left.');

      shown.markHp(entry(1), 1);
      expect(defeated()).toEqual([1]);
      saveAll();
    });

    it('count right when the clicks come faster than the row is drawn', () => {
      load(buildMinions(1, 2, 3, 4));
      const drawnBefore = entry(1);

      shown.markHp(drawnBefore, 3);
      shown.markHp(drawnBefore, 1);

      expect(defeated()).toEqual([1]);
      saveAll();
    });

    it('come back in the reverse order in which they went down', () => {
      load(buildMinions(1, 2, 3, 4));
      shown.markCreatureHp(4, 1);
      shown.markHp(entry(1), 3);
      expect(defeated()).toEqual([1, 2, 4]);

      shown.markHp(entry(1), 2);
      expect(defeated()).toEqual([1, 4]);
      shown.markHp(entry(1), 1);
      expect(defeated()).toEqual([4]);
      saveAll();
    });

    it('come back in that order too when one of them was marked in the stat block', () => {
      load(buildMinions(1, 2, 3, 4, 5));

      shown.markHp(entry(1), 2);
      shown.markCreatureHp(5, 1);
      shown.markHp(entry(1), 2);

      expect(defeated()).toEqual([1, 2]);
      saveAll();
    });

    it('that were down before come back last', () => {
      const [first, second, third] = buildMinions(1, 2, 3);
      load([first, second, { ...third, hitPointsMarked: 1, isDefeated: true }]);

      shown.markHp(entry(1), 2);
      shown.markHp(entry(1), 1);

      expect(defeated()).toEqual([3]);
      saveAll();
    });

    it('can be marked one by one, and the row counts them', () => {
      load(buildMinions(1, 2, 3, 4));

      shown.markCreatureHp(3, 1);
      shown.markCreatureStress(4, 1);

      expect(shown.announcement()).toBe('Reed Imp #4 marked 1 of 1 Stress.');
      expect(entry(1).defeatedCount).toBe(1);
      expect(saveAll()).toEqual([[3, { hitPointsMarked: 1 }], [3, { isDefeated: true }], [4, { stressMarked: 1 }]]);

      shown.markHp(entry(1), 2);
      expect(defeated()).toEqual([1, 3]);
      saveAll();
    });

    it('give and take tokens together', () => {
      const [first, second] = buildMinions(1, 2);
      load([first, { ...second, tokens: 1 }]);

      shown.addToken(entry(1));
      expect(shown.tokensOf(entry(1))).toBe(2);
      shown.removeToken(entry(1));
      shown.removeToken(entry(1));
      shown.removeToken(entry(1));

      expect(shown.tokensOf(entry(1))).toBe(0);
      saveAll();
    });
  });

  it('takes one out that has fled, and brings back one with full HP so that it can stand', () => {
    load([buildRunAdversary({ hitPointsMarked: 1 })]);

    shown.takeOut(entry(1));
    expect(row(1)).toMatchObject({ isDefeated: true, hitPointsMarked: 1 });
    shown.bringBack(entry(1));
    expect(row(1)).toMatchObject({ isDefeated: false, hitPointsMarked: 1 });

    shown.markHp(entry(1), 3);
    shown.bringBack(entry(1));
    expect(row(1)).toMatchObject({ isDefeated: false, hitPointsMarked: 2 });
    saveAll();
  });

  it('brings back one that has no HP at all', () => {
    load([buildRunAdversary({ hitPointMax: 0, isDefeated: true })]);

    shown.bringBack(entry(1));

    expect(saveAll()).toEqual([[1, { isDefeated: false }]]);
  });

  it('names what could not be saved for everyone in the row, and tries all of it again', () => {
    load(buildMinions(1, 2));
    shown.markHp(entry(1), 1);
    shown.markCreatureStress(2, 1);
    saveAll(500);

    expect(shown.notSaved(entry(1))).toEqual(['HP', 'Stress']);
    shown.retry(entry(1));

    expect(saveAll()).toEqual([[1, { hitPointsMarked: 1 }], [1, { isDefeated: true }], [2, { stressMarked: 1 }]]);
    expect(shown.notSaved(entry(1))).toEqual([]);
  });

  it('takes no changes once the fight has ended', () => {
    load([buildRunAdversary()], { status: 'COMPLETED' });

    expect(shown.isReadonly()).toBe(true);
  });
});
