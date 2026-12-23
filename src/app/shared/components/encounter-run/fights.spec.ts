import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { AuthService } from '../../../core/services/auth.service';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { Fights } from './fights';

const runsUrl = 'http://localhost:8080/api/dh/encounter-runs';

function buildRun(id: number, hitPointsMarked = 0): EncounterRunResponse {
  return {
    id,
    encounterId: 1,
    startedById: 1,
    status: 'ACTIVE',
    startedAt: '2026-01-01T00:00:00Z',
    adversaries: [{
      id: id * 10,
      adversaryId: 1,
      hitPointsMarked,
      hitPointMax: 6,
      stressMarked: 0,
      stressMax: 3,
      tokens: 0,
      isDefeated: false,
      displayOrder: 0,
    }],
    createdAt: '2026-01-01T00:00:00Z',
    lastModifiedAt: '2026-01-01T00:00:00Z',
  };
}

describe('Fights', () => {
  const user = signal<{ id: number } | null>({ id: 1 });
  let http: HttpTestingController;
  let fights: Fights;

  const mark = (runId: number) => fights.get(runId).change(runId * 10, () => ({ hitPointsMarked: 3 }));
  const expectSave = (runId: number) => http.expectOne(`${runsUrl}/${runId}/adversaries/${runId * 10}`);
  const closeTab = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  beforeEach(() => {
    user.set({ id: 1 });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { user } }],
    });
    http = TestBed.inject(HttpTestingController);
    fights = TestBed.inject(Fights);
    TestBed.tick();
    fights.add(buildRun(5));
  });

  afterEach(() => http.verify());

  it('loads one fight while a save in another gets no answer', () => {
    mark(5);
    const stuck = expectSave(5);

    fights.get(6).load();
    http.expectOne(`${runsUrl}/6`).flush(buildRun(6));

    expect(fights.get(6).run()?.id).toBe(6);
    stuck.flush(buildRun(5, 3));
  });

  it('keeps a change that fails after the fight was left, also when it is loaded again', () => {
    mark(5);
    expectSave(5).flush('no', { status: 500, statusText: 'Server Error' });

    fights.get(5).load();
    http.expectOne(`${runsUrl}/5`).flush(buildRun(5));

    expect(fights.get(5).run()?.adversaries[0].hitPointsMarked).toBe(3);
    expect(fights.get(5).failedLabels().get(50)).toEqual(['HP']);
    expect(fights.hasFailedChanges()).toBe(true);
  });

  it('lets go of what failed in any fight, and of nothing else', () => {
    fights.add(buildRun(6));
    mark(5);
    expectSave(5).flush('no', { status: 500, statusText: 'Server Error' });
    mark(6);

    fights.giveUpFailedChanges();

    expect(fights.hasFailedChanges()).toBe(false);
    expect(fights.get(5).run()?.adversaries[0].hitPointsMarked).toBe(0);
    expect(fights.get(6).run()?.adversaries[0].hitPointsMarked).toBe(3);
    expectSave(6).flush(buildRun(6, 3));
  });

  it('lets the browser ask before the tab closes, only while a fight has something unsaved', () => {
    expect(closeTab()).toBe(false);

    mark(5);
    expect(closeTab()).toBe(true);

    expectSave(5).flush(buildRun(5, 3));
    expect(closeTab()).toBe(false);
  });

  it('keeps unsaved changes for the same user who signs in again', () => {
    mark(5);
    expectSave(5).flush('no', { status: 401, statusText: 'Unauthorized' });

    user.set(null);
    TestBed.tick();
    user.set({ id: 1 });
    TestBed.tick();

    expect(fights.hasFailedChanges()).toBe(true);
  });

  it('keeps nothing for another user', () => {
    mark(5);
    expectSave(5).flush('no', { status: 401, statusText: 'Unauthorized' });

    user.set({ id: 2 });
    TestBed.tick();

    expect(fights.hasFailedChanges()).toBe(false);
    expect(fights.get(5).run()).toBeNull();
  });
});
