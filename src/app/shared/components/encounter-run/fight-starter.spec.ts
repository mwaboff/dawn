import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AuthService } from '../../../core/services/auth.service';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { FightStarter } from './fight-starter';
import { Fights } from './fights';

const API = 'http://localhost:8080/api/dh';
const adversaries = [{ adversaryId: 10 }];
const run = (marked = 0) => ({
  id: 5, encounterId: 3, status: 'ACTIVE', startedAt: '2026-01-02',
  adversaries: [{ id: 50, adversaryId: 10, hitPointsMarked: marked, hitPointMax: 6, stressMarked: 0, stressMax: 3, tokens: 0, isDefeated: false, displayOrder: 0 }],
}) as EncounterRunResponse;

describe('FightStarter', () => {
  let http: HttpTestingController;
  const said = () => TestBed.inject(Fights).get(5).earlierText();

  function start(marked = 0): void {
    TestBed.inject(FightStarter).start(3, undefined).subscribe();
    http.expectOne(`${API}/encounters/3/runs`).flush(run(marked));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { user: signal({ id: 1 }) } }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('says nothing about a fight that was started after the last save', () => {
    start();

    http.expectOne(`${API}/encounters/3`).flush({ lastModifiedAt: '2026-01-01', adversaries });

    expect(said()).toBe('');
  });

  it('says that a fight lacks the changes made since it started, and whether it has marks', () => {
    start(2);
    expect(said()).toBe('This fight was already in progress, so its marks are still here.');

    http.expectOne(`${API}/encounters/3`).flush({ lastModifiedAt: '2026-01-03', adversaries });

    expect(said()).toBe("This fight was already in progress, so its marks are still here. It doesn't have your latest changes.");
  });

  it('judges the fight as it is by now, which may have been restarted', () => {
    start();
    TestBed.inject(Fights).get(5).load();
    http.expectOne(`${API}/encounter-runs/5`).flush({ ...run(), startedAt: '2026-01-04' });

    http.expectOne(`${API}/encounters/3`).flush({ lastModifiedAt: '2026-01-03', adversaries });

    expect(said()).toBe('');
  });

  it('says nothing when the encounter cannot be loaded', () => {
    start();

    http.expectOne(`${API}/encounters/3`).flush('no', { status: 500, statusText: 'Server Error' });

    expect(said()).toBe('');
  });
});
