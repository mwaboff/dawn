import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { EncounterRunResponse } from '../../shared/models/encounter-run-api.model';
import { EncounterRunService } from '../../shared/services/encounter-run.service';
import { EncounterFights } from './encounter-fights.service';

const run = (id: number) => ({ id }) as EncounterRunResponse;

describe('EncounterFights', () => {
  let fights: EncounterFights;
  let getRuns: ReturnType<typeof vi.spyOn>;
  const ids = () => fights.runs().map(({ id }) => id);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), EncounterFights] });
    getRuns = vi.spyOn(TestBed.inject(EncounterRunService), 'getRuns').mockReturnValue(of([run(1)]));
    fights = TestBed.inject(EncounterFights);
  });

  it('loads them again when the GM comes back to the page, but only once asked for', () => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    expect(getRuns).not.toHaveBeenCalled();

    fights.load(7);
    getRuns.mockReturnValue(of([run(2)]));
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));

    expect(getRuns.mock.calls).toEqual([[{ campaignId: 7 }], [{ campaignId: 7 }]]);
    expect(ids()).toEqual([2]);
  });

  it('keeps what it knew, and a fight that was just started, when loading fails', () => {
    fights.load();
    getRuns.mockReturnValue(throwError(() => new Error('down')));

    fights.add(run(2));

    expect(ids()).toEqual([2, 1]);
  });
});
