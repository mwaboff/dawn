import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignCharacterSheet, CampaignResponse } from '../../../shared/models/campaign-api.model';
import { ANSWER_TIMEOUT_MS } from '../../../shared/utils/save-queue';
import { GmScreenContext } from './gm-screen-context.service';
import { PartySheets } from './party-sheets.service';

const SHEET_URL = 'http://localhost:8080/api/dh/character-sheets/';

function member(id: number, lastModifiedAt = 'monday'): CampaignCharacterSheet {
  return { id, name: `Hero ${id}`, level: 1, ownerId: 2, createdAt: '', lastModifiedAt };
}

describe('PartySheets', () => {
  let httpMock: HttpTestingController;
  let party: PartySheets;

  const request = (id: number): TestRequest => httpMock.expectOne(r => r.url === `${SHEET_URL}${id}`);
  const answer = (load: TestRequest, hitPointMarked = 0, lastModifiedAt = 'monday') =>
    load.flush({ id: 1, name: '', level: 1, hitPointMarked, lastModifiedAt });
  const fail = (load: TestRequest) => load.flush('no', { status: 500, statusText: 'Refused' });
  const hitPoints = (id: number) => party.sheets().get(id)?.hitPointMarked;

  function setMembers(playerCharacters: CampaignCharacterSheet[], nonPlayerCharacters: CampaignCharacterSheet[] = []): void {
    TestBed.inject(GmScreenContext).campaign.set({ id: 7, playerCharacters, nonPlayerCharacters } as unknown as CampaignResponse);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), GmScreenContext, PartySheets],
    });
    httpMock = TestBed.inject(HttpTestingController);
    party = TestBed.inject(PartySheets);
    setMembers([member(1)], [member(2)]);
    party.loadChanged();
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  function loadBoth(): void {
    answer(request(1));
    answer(request(2));
  }

  it('loads player characters and NPCs with everything the stat block shows', () => {
    const first = request(1);
    expect(first.request.params.get('expand')?.split(',')).toEqual(expect.arrayContaining(['inventoryWeapons', 'actions', 'associatedDomain']));
    answer(first);
    answer(request(2));

    expect([...party.sheets().keys()]).toEqual([1, 2]);
  });

  it('adds the Hope slots that companions give to each sheet', () => {
    request(1).flush({ id: 1, name: '', level: 1, lastModifiedAt: 'monday', companionGrantedHopeSlots: 1 });
    answer(request(2));

    expect([1, 2].map(id => party.sheets().get(id)?.companionHopeSlots)).toEqual([1, 0]);
  });

  it('keeps the old sheet until the new one arrives', () => {
    loadBoth();
    setMembers([member(1, 'tuesday')], [member(2)]);
    party.loadChanged();
    expect(hitPoints(1)).toBe(0);

    answer(request(1), 3, 'tuesday');
    expect(hitPoints(1)).toBe(3);
  });

  it('keeps when a sheet that now fails was last known to be current', () => {
    vi.useFakeTimers({ now: 1_000 });
    loadBoth();
    vi.setSystemTime(9_000);
    party.loadChanged();

    vi.setSystemTime(13_000);
    setMembers([member(1, 'tuesday')], [member(2)]);
    party.loadChanged();
    fail(request(1));

    expect([...party.failedSince()]).toEqual([[1, 9_000]]);

    vi.setSystemTime(17_000);
    party.loadChanged();
    fail(request(1));
    expect(party.failedSince().get(1)).toBe(9_000);
  });

  it('has no such time for a sheet that never loaded', () => {
    fail(request(1));
    answer(request(2));

    expect(party.failedSince().get(1)).toBeNull();
  });

  it('does not ask twice while a sheet is on its way', () => {
    party.loadChanged();

    loadBoth();
  });

  it('asks again when the sheet that arrived is older than the campaign says by now', () => {
    loadBoth();
    setMembers([member(1, 'tuesday')], [member(2)]);
    party.loadChanged();
    const slow = request(1);
    setMembers([member(1, 'wednesday')], [member(2)]);
    party.loadChanged();
    answer(slow, 3, 'tuesday');
    party.loadChanged();

    answer(request(1), 4, 'wednesday');
    party.loadChanged();
    expect(hitPoints(1)).toBe(4);
  });

  it('keeps the old sheet when loading fails, says so, and tries again', () => {
    loadBoth();
    party.loadAll().subscribe();
    fail(request(1));
    answer(request(2), 5);
    expect(hitPoints(1)).toBe(0);
    expect(hitPoints(2)).toBe(5);
    expect([...party.failedSince().keys()]).toEqual([1]);

    party.loadChanged();
    answer(request(1), 3);
    expect(hitPoints(1)).toBe(3);
    expect(party.failedSince().size).toBe(0);
  });

  it('gives up on a sheet that never answers, so that it can be asked for again', () => {
    loadBoth();
    vi.useFakeTimers();
    party.loadAll().subscribe();
    request(1);
    answer(request(2));
    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
    expect([...party.failedSince().keys()]).toEqual([1]);

    party.loadChanged();
    answer(request(1), 3);
  });

  it('loads every sheet, and ignores an answer from before that', () => {
    const [oldFirst, oldSecond] = [request(1), request(2)];
    const done = vi.fn();
    party.loadAll().subscribe({ complete: done });
    answer(request(1), 3);
    answer(oldFirst, 1);
    fail(oldSecond);
    expect(done).not.toHaveBeenCalled();
    answer(request(2), 4);

    expect(hitPoints(1)).toBe(3);
    expect(hitPoints(2)).toBe(4);
    expect(party.failedSince().size).toBe(0);
    expect(done).toHaveBeenCalledOnce();
  });

  it('is done at once when nobody is in the campaign', () => {
    loadBoth();
    setMembers([]);
    const done = vi.fn();
    party.loadAll().subscribe({ complete: done });

    expect(done).toHaveBeenCalledOnce();
  });

  it('asks for four sheets at a time', () => {
    loadBoth();
    setMembers([1, 2, 3, 4, 5, 6].map(id => member(id)));
    party.loadAll().subscribe();
    const first = httpMock.match(() => true);
    expect(first).toHaveLength(4);

    first.forEach(load => answer(load));
    answer(request(5));
    answer(request(6));
  });
});
