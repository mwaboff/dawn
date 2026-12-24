import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { Fights } from '../encounter-run/fights';
import { FightList } from './fight-list';

const RUNS_URL = 'http://localhost:8080/api/dh/encounter-runs';

function run(id: number, status: EncounterRunResponse['status'] = 'ACTIVE'): EncounterRunResponse {
  const adversaries = [{ id: id * 10, adversaryId: 1, hitPointsMarked: 0, hitPointMax: 6, tokens: 0, isDefeated: false, displayOrder: 0 }];
  return { id, encounterId: id, status, adversaries } as EncounterRunResponse;
}

describe('FightList', () => {
  let list: FightList;
  let http: HttpTestingController;
  const shown = () => list.all().map(({ id, status }) => `${id} ${status}`);
  const answer = (runs: EncounterRunResponse[], url = RUNS_URL) => http.expectOne(url).flush(runs);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), FightList, { provide: AuthService, useValue: { user: signal({ id: 1 }) } }],
    });
    list = TestBed.inject(FightList);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads every fight of the GM, or of the campaign, in one request', () => {
    list.reload();
    answer([run(2), run(1, 'COMPLETED')]);
    expect(shown()).toEqual(['2 ACTIVE', '1 COMPLETED']);
    expect(list.inProgress().map(({ id }) => id)).toEqual([2]);

    list.setCampaign(7);
    expect(list.hasLoaded()).toBe(false);
    answer([run(3)], `${RUNS_URL}?campaignId=7`);
    expect(shown()).toEqual(['3 ACTIVE']);
  });

  it('asks nothing for a campaign until it is used', () => {
    list.setCampaign(7);
    http.expectNone(() => true);
  });

  it('loads again when the GM comes back, once it has been used', () => {
    const comeBack = () => {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
    };
    comeBack();
    http.expectNone(() => true);

    list.reload();
    answer([run(1)]);
    comeBack();
    answer([run(2)]);
    expect(shown()).toEqual(['2 ACTIVE']);
  });

  it('takes out a deleted fight, also of an answer that was on its way', () => {
    list.reload();
    answer([run(2), run(1)]);
    list.reload();
    const early = http.expectOne(RUNS_URL);

    list.remove(2);

    expect(shown()).toEqual(['1 ACTIVE']);
    expect(early.cancelled).toBe(true);
    answer([run(1)]);
  });

  it('takes the newest of two answers', () => {
    list.reload();
    const first = http.expectOne(RUNS_URL);
    list.reload();
    answer([run(2)]);

    expect(first.cancelled).toBe(true);
    expect(shown()).toEqual(['2 ACTIVE']);
  });

  it('keeps the known fights when loading fails, and can try again', () => {
    list.reload();
    answer([run(1)]);
    list.reload();
    http.expectOne(RUNS_URL).flush('no', { status: 500, statusText: 'Server Error' });
    expect(shown()).toEqual(['1 ACTIVE']);
    expect(list.loadFailed()).toBe(true);

    list.reload();
    answer([run(2)]);
    expect(list.loadFailed()).toBe(false);
    expect(shown()).toEqual(['2 ACTIVE']);
  });

  it('shows a fight as ended as soon as the fight itself knows', () => {
    list.reload();
    answer([run(1), run(2)]);
    TestBed.inject(Fights).get(1).end(() => true);
    http.expectOne(`${RUNS_URL}/1/complete`).flush(run(1, 'COMPLETED'));

    expect(shown()).toEqual(['1 COMPLETED', '2 ACTIVE']);
  });

  it('knows of marks that could not be saved in any of its fights', () => {
    const fight = TestBed.inject(Fights).get(2);
    fight.load();
    http.expectOne(`${RUNS_URL}/2`).flush(run(2));
    list.reload();
    answer([run(1), run(2)]);
    expect(list.hasFailedMarks()).toBe(false);

    fight.change(20, () => ({ tokens: 1 }));
    http.expectOne(`${RUNS_URL}/2/adversaries/20`).flush('no', { status: 500, statusText: 'Server Error' });
    expect(list.hasFailedMarks()).toBe(true);
  });

  it('adds a fight that was just started, also when an older answer is on its way', () => {
    list.reload();
    answer([run(1)]);
    list.add(run(2));
    expect(shown()).toEqual(['2 ACTIVE', '1 ACTIVE']);

    list.reload();
    const older = http.expectOne(RUNS_URL);
    list.add(run(3));
    expect(older.cancelled).toBe(true);
    answer([run(3), run(2), run(1)]);
    expect(shown()).toHaveLength(3);
  });
});
