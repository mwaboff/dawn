import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AuthService } from '../../../core/services/auth.service';
import { buildRun, buildRunAdversary } from '../../testing/build-fight';
import { FightStarter } from './fight-starter';
import { Fights } from './fights';

const API = 'http://localhost:8080/api/dh';
const run = (marked = 0) => buildRun({ encounterId: 3, startedAt: '2026-01-02', adversaries: [buildRunAdversary({ hitPointsMarked: marked })] });

describe('FightStarter', () => {
  let http: HttpTestingController;
  const said = () => TestBed.inject(Fights).get(5).earlierText();

  function start(editedAt: string, marked = 0): void {
    TestBed.inject(FightStarter).start(3, undefined, editedAt).subscribe();
    http.expectOne(`${API}/encounters/3/runs`).flush(run(marked));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { user: signal({ id: 1 }) } }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('says nothing about a fight that was started after the last edit', () => {
    start('2026-01-01');

    expect(said()).toBe('');
  });

  it('says whether a fight that was in progress has marks', () => {
    start('2026-01-01', 2);

    expect(said()).toBe('This fight was already in progress, so its marks are still here.');
  });

  it('says that a fight lacks the changes made since it started', () => {
    start('2026-01-03', 2);

    expect(said()).toBe("This fight was already in progress, so its marks are still here. It doesn't have your latest changes.");
  });
});
