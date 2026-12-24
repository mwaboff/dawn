import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';

import { AuthService } from '../../core/services/auth.service';
import { LastFight } from './last-fight.service';

describe('LastFight', () => {
  let lastFight: LastFight;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: AuthService, useValue: { user: () => ({ id: 1 }) } }],
    });
    lastFight = TestBed.inject(LastFight);
  });

  it("keeps a request for its campaign's GM screen until that one takes it, and once", () => {
    lastFight.showOnArrival(7, 42);

    expect([lastFight.requested(8), lastFight.takeRequest(8)]).toEqual([null, null]);
    expect([lastFight.requested(7), lastFight.takeRequest(7), lastFight.takeRequest(7)]).toEqual([42, 42, null]);
    expect(lastFight.read(7)).toBe(42);
  });
});
