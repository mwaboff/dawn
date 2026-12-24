import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../../models/encounter-run-api.model';
import { FeatureCost } from '../../utils/feature-cost.utils';
import { EncounterRunService } from '../../services/encounter-run.service';
import { buildMinions, buildRun, buildRunAdversary, buildStatBlock } from '../../testing/build-fight';
import { FearChange } from './fight-fear';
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

  describe('removing', () => {
    const [one, two, three] = [1, 2, 3].map(id => buildRunAdversary({ id, displayOrder: id }));
    const leaves = () => http.expectOne(({ method }) => method === 'DELETE');

    it.each<{ which: string; others: Partial<EncounterRunAdversaryResponse>[]; leaving: number }>([
      { which: 'the last of them, never the first', others: [{}, {}], leaving: 3 },
      { which: 'one without marks before a marked one', others: [{}, { stressMarked: 1 }], leaving: 2 },
      { which: 'a standing one before a defeated one', others: [{ tokens: 1 }, { isDefeated: true }], leaving: 2 },
      { which: 'a defeated one rather than the first', others: [{ isDefeated: true }, { isDefeated: true }], leaving: 3 },
    ])('takes of Minions $which', ({ others, leaving }) => {
      const [first, ...rest] = buildMinions(1, 2, 3);
      load([first, ...rest.map((minion, index) => ({ ...minion, ...others[index] }))]);

      shown.removeOne(entry(1));

      const request = leaves();
      expect(request.request.url).toBe(`${runUrl}/adversaries/${leaving}`);
      request.flush(buildRun({ adversaries: [first] }));
    });

    it.each([
      { open: 2, after: 3 },
      { open: 3, after: 2 },
    ])('goes on from $open to $after once the open one is gone', ({ open, after }) => {
      load([one, two, three]);
      shown.open(open);

      shown.removeOne(entry(open));
      expect(shown.openId()).toBe(open);
      leaves().flush(buildRun({ adversaries: [one, two, three].filter(({ id }) => id !== open) }));

      expect(shown.openId()).toBe(after);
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

  it('counts everything that is not saved, and tries it again with one call', () => {
    load([buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1 })]);
    shown.markCreatureHp(1, 1);
    shown.markCreatureStress(1, 1);
    shown.setCondition(entry(2), 'Hidden', true);
    expect(shown.notSavedCount()).toBe(0);
    http.expectOne(`${runUrl}/adversaries/1`).flush('no', { status: 500, statusText: 'Refused' });
    http.expectOne(`${runUrl}/adversaries/1`).flush('no', { status: 500, statusText: 'Refused' });
    http.expectOne(`${runUrl}/adversaries/2/conditions`).flush('no', { status: 500, statusText: 'Refused' });
    expect(shown.notSavedCount()).toBe(3);

    shown.retryAll();
    expect(shown.notSavedCount()).toBe(0);
    // What the server has: everything but the Stress.
    const saved = { ...fight.run()!, adversaries: fight.run()!.adversaries.map(row => ({ ...row, stressMarked: 0 })) };
    http.expectOne(`${runUrl}/adversaries/1`).flush(saved);
    http.expectOne(`${runUrl}/adversaries/1`).flush('no', { status: 500, statusText: 'Refused' });
    http.expectOne(`${runUrl}/adversaries/2/conditions`).flush(saved);

    expect(shown.notSavedCount()).toBe(1);
    expect(shown.notSaved(entry(1))).toEqual(['Stress']);
  });

  it('leaves the Fear of the campaign out of a fight without one', () => {
    const setFear = vi.fn();
    shown = new ShownFight(signal(fight), { fear: signal(3), fearFailed: signal(true), setFear });
    load([buildRunAdversary()]);

    expect(shown.notSavedCount()).toBe(0);
    shown.retryAll();
    expect(setFear).not.toHaveBeenCalled();
  });

  describe('the GM turn', () => {
    const fear = signal(5);
    let isDropped = signal(false);
    const setFear = (value: number): FearChange => {
      fear.set(value);
      return { isDropped: (isDropped = signal(false)) };
    };
    const now = (id = 1) => ({ spotlights: row(id).spotlightsTaken, stress: row(id).stressMarked, fear: fear() });
    const stress = (amount: number, spotlightsOwner = false): FeatureCost => ({ resource: 'stress', amount, spotlightsOwner });

    beforeEach(() => {
      fear.set(5);
      shown = new ShownFight(signal(fight), { fear, fearFailed: signal(false), setFear });
    });

    function loadInCampaign(adversaries: EncounterRunAdversaryResponse[]): void {
      load(adversaries, { campaignId: 7 });
    }

    const two = () => [buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1 })];

    it('has a first spotlight for free, and the others for 1 Fear', () => {
      loadInCampaign(two());

      shown.spotlight(entry(1));
      expect([now(1).fear, shown.announcement()]).toEqual([5, 'Marsh Warden 1 has the spotlight.']);
      shown.spotlight(entry(2));
      shown.spotlight(entry(2));

      expect(now(2)).toMatchObject({ spotlights: 2, fear: 3 });
      expect(shown.actedCount()).toBe(2);
      expect(shown.announcement()).toBe('Marsh Warden 2 has the spotlight for 1 Fear.');
      saveAll();
    });

    it('has no free spotlight for one that always costs a Fear', () => {
      const adversary = buildStatBlock({ features: [{ name: 'Slow', description: 'You must spend a Fear to spotlight the Warden.' }] });
      loadInCampaign([buildRunAdversary({ adversary })]);

      shown.spotlight(entry(1));

      expect(now()).toMatchObject({ spotlights: 1, fear: 4 });
      saveAll();
    });

    it('gives the spotlight without enough Fear too, takes none, and returns none', () => {
      loadInCampaign(two());
      fear.set(0);
      shown.spotlight(entry(1));

      shown.spotlight(entry(2));
      expect(now(2)).toMatchObject({ spotlights: 1, fear: 0 });
      shown.takeBackSpotlight(entry(2));

      expect(now(2)).toMatchObject({ spotlights: 0, fear: 0 });
      saveAll();
    });

    it('takes back one spotlight after the other, each with what was paid for it', () => {
      loadInCampaign([buildRunAdversary()]);
      shown.spotlight(entry(1));
      shown.spotlight(entry(1));
      shown.pay(stress(2, true), entry(1));
      expect(now()).toEqual({ spotlights: 3, stress: 2, fear: 4 });

      shown.takeBackSpotlight(entry(1));
      expect(now()).toEqual({ spotlights: 2, stress: 0, fear: 4 });
      expect(shown.announcement()).toBe('Spotlight of Marsh Warden taken back, and 2 Stress.');
      shown.takeBackSpotlight(entry(1));
      expect(now()).toEqual({ spotlights: 1, stress: 0, fear: 5 });
      shown.takeBackSpotlight(entry(1));
      shown.takeBackSpotlight(entry(1));
      expect(now()).toEqual({ spotlights: 0, stress: 0, fear: 5 });
      saveAll();
    });

    it('returns no Fear that the GM has got back in the Fear counter, because it could not be saved', () => {
      loadInCampaign(two());
      shown.spotlight(entry(1));
      shown.spotlight(entry(2));
      expect(shown.returnedCost(entry(2))).toMatchObject({ resource: 'fear', amount: 1 });

      isDropped.set(true);
      fear.set(5);
      expect(shown.returnedCost(entry(2))).toBeUndefined();
      shown.takeBackSpotlight(entry(2));

      expect(now(2)).toMatchObject({ spotlights: 0, fear: 5 });
      saveAll();
    });

    it('pays for a feature with one click, and only if there is enough', () => {
      loadInCampaign([buildRunAdversary({ stressMarked: 1 })]);

      shown.pay({ resource: 'fear', amount: 2 }, entry(1));
      shown.pay({ resource: 'fear', amount: 4 }, entry(1));
      shown.pay(stress(2), entry(1));
      expect(now()).toEqual({ spotlights: 0, stress: 1, fear: 3 });
      expect([shown.canPay(stress(1), entry(1)), shown.canPay(stress(2), entry(1))]).toEqual([true, false]);

      shown.pay(stress(1), entry(1));
      shown.pay({ resource: 'hitPoints', amount: 1 }, entry(1));

      expect(row(1)).toMatchObject({ stressMarked: 2, hitPointsMarked: 1, spotlightsTaken: 0 });
      saveAll();
    });

    it('marks the Stress of the first Minion standing that has room, and takes it back from the same one', () => {
      const [first, second, third] = buildMinions(1, 2, 3);
      loadInCampaign([{ ...first, isDefeated: true }, { ...second, stressMarked: 1 }, third]);

      shown.pay(stress(1, true), entry(1));
      expect([row(3).stressMarked, shown.actedCount()]).toEqual([1, 1]);
      shown.takeBackSpotlight(entry(1));

      expect([row(2).stressMarked, row(3).stressMarked, shown.actedCount()]).toEqual([1, 0, 0]);
      saveAll();
    });

    it('has no Fear to spend in a fight without a campaign, and marks all the same', () => {
      load(two());
      shown.spotlight(entry(1));
      shown.spotlight(entry(2));

      expect(shown.fear()).toBeUndefined();
      expect(shown.canPay({ resource: 'fear', amount: 1 })).toBe(false);
      expect(now(2)).toMatchObject({ spotlights: 1, fear: 5 });
      saveAll();
    });

    it('ends for everyone, and goes on where it was when the GM takes that back', () => {
      loadInCampaign(two());
      shown.spotlight(entry(1));
      shown.spotlight(entry(2));
      saveAll();
      expect(shown.canTakeBackEnd()).toBe(false);

      shown.endTurn();
      expect([shown.actedCount(), shown.canTakeBackEnd(), fear()]).toEqual([0, true, 4]);
      shown.takeBackEnd();
      expect([now(1).spotlights, now(2).spotlights, shown.canTakeBackEnd()]).toEqual([1, 1, false]);

      shown.takeBackSpotlight(entry(2));
      expect(fear()).toBe(5);
      http.expectOne(`${runUrl}/end-gm-turn`).flush(fight.run()!);
      saveAll();
    });

    it('returns nothing of the last turn in the next one', () => {
      loadInCampaign(two());
      shown.spotlight(entry(1));
      shown.spotlight(entry(2));
      saveAll();
      shown.endTurn();
      http.expectOne(`${runUrl}/end-gm-turn`).flush(fight.run()!);
      // This spotlight is another GM's.
      loadInCampaign([buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1, spotlightsTaken: 1 })]);

      expect(shown.returnedCost(entry(2))).toBeUndefined();
      shown.takeBackSpotlight(entry(2));

      expect(now(2)).toMatchObject({ spotlights: 0, fear: 4 });
      saveAll();
    });

    it('returns no more Fear than the GM can hold', () => {
      loadInCampaign(two());
      shown.spotlight(entry(1));
      shown.spotlight(entry(2));
      fear.set(12);

      shown.takeBackSpotlight(entry(2));

      expect(fear()).toBe(12);
      saveAll();
    });

    it('returns the same to another view of the fight, but no Fear where it is not counted', () => {
      loadInCampaign(two());
      shown.spotlight(entry(1));
      shown.spotlight(entry(2));

      expect(new ShownFight(signal(fight)).returnedCost(entry(2))).toBeUndefined();
      shown = new ShownFight(signal(fight), { fear, fearFailed: signal(false), setFear });
      expect(shown.returnedCost(entry(2))).toEqual({ resource: 'fear', amount: 1 });
      shown.takeBackSpotlight(entry(2));

      expect(now(2)).toMatchObject({ spotlights: 0, fear: 5 });
      saveAll();
    });

    it('stays ended once somebody is in the spotlight again, also if another GM did that', () => {
      loadInCampaign(two());
      shown.spotlight(entry(1));
      saveAll();
      shown.endTurn();
      http.expectOne(`${runUrl}/end-gm-turn`).flush(fight.run()!);
      expect(shown.canTakeBackEnd()).toBe(true);

      loadInCampaign([buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1, spotlightsTaken: 1 })]);
      expect(shown.canTakeBackEnd()).toBe(false);
      loadInCampaign(two());

      expect(shown.canTakeBackEnd()).toBe(false);
    });

    it('says which rows could not be restored', () => {
      loadInCampaign(two());
      shown.spotlight(entry(1));
      shown.spotlight(entry(2));
      saveAll();
      shown.endTurn();
      http.expectOne(`${runUrl}/end-gm-turn`).flush(fight.run()!);

      shown.takeBackEnd();
      http.expectOne(`${runUrl}/adversaries/1`).flush(fight.run()!);
      http.expectOne(`${runUrl}/adversaries/2`).flush('no', { status: 500, statusText: 'Refused' });

      expect([shown.notSaved(entry(1)), shown.notSaved(entry(2))]).toEqual([[], ['Spotlight']]);
    });

    it('puts a condition on a row, and takes it off everyone in it', () => {
      const [first, second] = buildMinions(1, 2);
      const hiddenSecond = { ...second, conditions: [{ id: 5, name: 'Hidden' }] };
      loadInCampaign([{ ...first, conditions: [{ id: 4, name: 'Hidden' }] }, hiddenSecond]);

      shown.setCondition(entry(1), 'Hidden', false);
      expect(entry(1).conditions).toEqual([]);
      http.expectOne(`${runUrl}/adversaries/1/conditions/4`).flush(buildRun({ campaignId: 7, adversaries: [first, hiddenSecond] }));
      expect(entry(1).conditions).toEqual([]);
      http.expectOne(`${runUrl}/adversaries/2/conditions/5`).flush(fight.run()!);

      shown.setCondition(entry(1), 'Soaked', true);
      expect(entry(1).conditions).toEqual(['Soaked']);
      expect(shown.announcement()).toBe('Reed Imp is Soaked.');
      http.expectOne(`${runUrl}/adversaries/1/conditions`).flush(fight.run()!);
    });
  });

  it('takes no changes once the fight has ended', () => {
    load([buildRunAdversary()], { status: 'COMPLETED' });

    expect(shown.isReadonly()).toBe(true);
  });
});
