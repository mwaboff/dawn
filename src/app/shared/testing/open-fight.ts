import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { FightState } from '../components/encounter-run/fight-state';
import { FightFear } from '../components/encounter-run/fight-fear';
import { ShownFight } from '../components/encounter-run/shown-fight';
import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../models/encounter-run-api.model';
import { EncounterRunService } from '../services/encounter-run.service';
import { buildRun } from './build-fight';

/** A loaded fight as the roster and the stat block see it, for the spec of one of their parts. */
export function openFight(adversaries: EncounterRunAdversaryResponse[], overrides: Partial<EncounterRunResponse> = {}, fear?: FightFear) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const http = TestBed.inject(HttpTestingController);
  const fight = new FightState(5, TestBed.inject(EncounterRunService), () => true);
  fight.load();
  http.expectOne(({ method }) => method === 'GET').flush(buildRun({ adversaries, ...overrides }));

  /** Answers every save, also those that wait for it. */
  const answerSaves = (status = 200) => {
    const openSaves = () => http.match(({ method }) => method !== 'GET');
    for (let saves = openSaves(); saves.length > 0; saves = openSaves()) {
      saves.forEach(save => status === 200 ? save.flush(fight.run()!) : save.flush('no', { status, statusText: 'Refused' }));
    }
  };
  return { fight, shown: new ShownFight(signal(fight), fear), answerSaves };
}
