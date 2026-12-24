import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { CampaignCharacterSheet, CampaignResponse } from '../../../shared/models/campaign-api.model';
import { ANSWER_TIMEOUT_MS } from '../../../shared/utils/save-queue';
import { CampaignLive } from './campaign-live.service';
import { GmNotes } from './gm-notes.service';
import { GmScreenContext } from './gm-screen-context.service';
import { PartySheets } from './party-sheets.service';

const CAMPAIGN_URL = 'http://localhost:8080/api/dh/campaigns/7';
const SHEET_URL = 'http://localhost:8080/api/dh/character-sheets/';

function member(id: number, lastModifiedAt = 'monday'): CampaignCharacterSheet {
  return { id, name: `Hero ${id}`, level: 1, ownerId: 2, createdAt: '', lastModifiedAt };
}

function campaign(overrides: Partial<CampaignResponse> = {}): CampaignResponse {
  return {
    id: 7, name: 'The Hollow Road', creatorId: 1, gameMasterIds: [1], playerIds: [], pendingCharacterSheetIds: [],
    playerCharacterIds: [], playerCharacters: [member(42)], nonPlayerCharacterIds: [], nonPlayerCharacters: [],
    fear: 3, gmNotes: 'start', gmNotesVersion: 1, isEnded: false, createdAt: '', lastModifiedAt: '',
    ...overrides,
  };
}

describe('CampaignLive', () => {
  let httpMock: HttpTestingController;
  let context: GmScreenContext;
  let notes: GmNotes;
  let live: CampaignLive;
  const user = signal<{ id: number } | null>(null);
  const isAdmin = signal(false);

  const checks = (): TestRequest[] => httpMock.match(r => r.url === CAMPAIGN_URL);
  const theCheck = (): TestRequest => httpMock.expectOne(r => r.url === CAMPAIGN_URL);
  const noCheck = () => httpMock.expectNone(r => r.url === CAMPAIGN_URL);
  const refuse = (request: TestRequest, status: number) => request.flush('no', { status, statusText: 'Refused' });
  const sheetIds = (): number[] => httpMock.match(r => r.url.startsWith(SHEET_URL)).map(request => {
    const id = Number(request.request.url.slice(SHEET_URL.length));
    const { lastModifiedAt } = context.campaign()!.playerCharacters!.find(sheet => sheet.id === id)!;
    request.flush({ id, name: '', level: 1, lastModifiedAt, experienceIds: [], domainCardIds: [] });
    return id;
  });

  /** The page has loaded, and the first check found nothing new. */
  function open(loaded = campaign()): void {
    context.setCampaign(loaded);
    notes.open(loaded);
    live.start();
    sheetIds();
    theCheck().flush(loaded);
  }

  function setHidden(isHidden: boolean): void {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(isHidden);
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    user.set({ id: 1 });
    isAdmin.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), GmScreenContext, GmNotes, PartySheets, CampaignLive,
        { provide: AuthService, useValue: { user, isAdmin } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    context = TestBed.inject(GmScreenContext);
    notes = TestBed.inject(GmNotes);
    live = TestBed.inject(CampaignLive);
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  describe('when it checks', () => {
    it('asks at once when the page opens, for the campaign with everyone in it', () => {
      context.setCampaign(campaign());
      live.start();
      sheetIds();

      const request = theCheck();
      expect(request.request.params.get('expand')).toBe('playerCharacters,nonPlayerCharacters');
      request.flush(campaign());
    });

    it('asks again 4 seconds after an answer', () => {
      open();
      vi.advanceTimersByTime(3_999);
      noCheck();
      vi.advanceTimersByTime(1);

      theCheck().flush(campaign());
    });

    it('waits for a slow answer before the next check', () => {
      open();
      vi.advanceTimersByTime(4_000);
      const slow = theCheck();
      vi.advanceTimersByTime(9_000);
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      live.checkNow();
      noCheck();

      slow.flush(campaign());
      sheetIds();
      vi.advanceTimersByTime(3_999);
      noCheck();
      vi.advanceTimersByTime(1);
      theCheck().flush(campaign());
    });

    it('stops while the tab is hidden, and asks at once when the GM comes back', () => {
      open();
      setHidden(true);
      vi.advanceTimersByTime(60_000);
      noCheck();

      setHidden(false);
      theCheck().flush(campaign());
      vi.advanceTimersByTime(4_000);
      theCheck().flush(campaign());
    });

    it('goes on in a window that is only behind another one', () => {
      open();
      window.dispatchEvent(new Event('blur'));
      vi.advanceTimersByTime(4_000);

      theCheck().flush(campaign());
    });

    it('stops when the page is left, also with a check on its way', () => {
      open();
      vi.advanceTimersByTime(4_000);
      const request = theCheck();
      TestBed.resetTestingModule();
      request.flush(campaign({ fear: 9 }));
      vi.advanceTimersByTime(60_000);

      expect(context.fear()).toBe(3);
      noCheck();
    });

    it('stops when the page is left between two checks', () => {
      open();
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      TestBed.resetTestingModule();

      expect(vi.getTimerCount()).toBe(0);
    });

    it('stops when nobody is signed in', () => {
      open();
      user.set(null);
      vi.advanceTimersByTime(60_000);
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      live.checkNow();

      noCheck();
      expect(live.checkingNow()).toBe(false);
    });

    it('ignores the answer to a check that was on its way when the GM signed out', () => {
      open();
      vi.advanceTimersByTime(4_000);
      user.set(null);
      theCheck().flush(campaign({ fear: 9 }));

      expect(context.fear()).toBe(3);
      expect(live.connection()).toBe('live');
    });
  });

  describe('after a failure', () => {
    it('waits 8, 16 and then 30 seconds, and 4 again after an answer', () => {
      open();
      vi.advanceTimersByTime(4_000);
      refuse(theCheck(), 500);
      for (const wait of [8_000, 16_000, 30_000, 30_000]) {
        expect(live.connection()).toBe('failing');
        vi.advanceTimersByTime(wait - 1);
        noCheck();
        vi.advanceTimersByTime(1);
        refuse(theCheck(), 500);
      }

      vi.advanceTimersByTime(30_000);
      theCheck().flush(campaign());
      expect(live.connection()).toBe('live');
      vi.advanceTimersByTime(4_000);
      refuse(theCheck(), 500);
      vi.advanceTimersByTime(8_000);
      theCheck().flush(campaign());
    });

    it('keeps what is on screen, and how old it is', () => {
      open();
      const { lastChecked } = live;
      const before = lastChecked();
      vi.advanceTimersByTime(4_000);
      theCheck().error(new ProgressEvent('error'));

      expect(lastChecked()).toBe(before);
      expect(context.campaign()?.playerCharacters).toHaveLength(1);
      expect(TestBed.inject(PartySheets).sheets().has(42)).toBe(true);
    });

    it('counts a missing answer as a failure', () => {
      open();
      vi.advanceTimersByTime(4_000);
      const request = theCheck();
      vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

      expect(request.cancelled).toBe(true);
      expect(live.connection()).toBe('failing');
    });

    it('stops when the server says the GM is signed out, and tries again when they come back', () => {
      open();
      notes.type('typed');
      vi.advanceTimersByTime(4_000);
      refuse(httpMock.expectOne(`${CAMPAIGN_URL}/gm-notes`), 401);
      refuse(theCheck(), 401);
      vi.advanceTimersByTime(60_000);
      noCheck();
      expect(live.connection()).toBe('signedOut');
      expect(user()).not.toBeNull();
      expect(notes.text()).toBe('typed');

      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      theCheck().flush(campaign());
      expect(live.connection()).toBe('live');
    });

    it.each([[403, 'notGameMaster'], [404, 'gone']])('stops for good after a %i', (status, connection) => {
      open();
      vi.advanceTimersByTime(4_000);
      refuse(theCheck(), status);
      vi.advanceTimersByTime(60_000);
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));

      noCheck();
      expect(live.connection()).toBe(connection);
    });
  });

  it('stops when the user is only a player now, and changes nothing on screen', () => {
    open();
    vi.advanceTimersByTime(4_000);
    theCheck().flush(campaign({ gameMasterIds: [5], fear: 9 }));
    vi.advanceTimersByTime(60_000);

    noCheck();
    expect(live.connection()).toBe('notGameMaster');
    expect(context.fear()).toBe(3);
  });

  it('goes on for an admin who is not a GM of the campaign', () => {
    isAdmin.set(true);
    open(campaign({ gameMasterIds: [5] }));
    vi.advanceTimersByTime(4_000);
    theCheck().flush(campaign({ gameMasterIds: [5], fear: 9 }));

    expect(context.fear()).toBe(9);
  });

  describe('Fear', () => {
    it('shows what another GM set', () => {
      open();
      vi.advanceTimersByTime(4_000);
      theCheck().flush(campaign({ fear: 9 }));

      expect(context.fear()).toBe(9);
    });

    it('keeps a change made while an older answer is on its way', () => {
      open();
      vi.advanceTimersByTime(4_000);
      const slow = theCheck();
      context.setFear(4);
      vi.advanceTimersByTime(3_000);
      slow.flush(campaign({ fear: 3 }));
      expect(context.fear()).toBe(4);

      httpMock.expectOne(`${CAMPAIGN_URL}/fear`).flush(campaign({ fear: 4 }));
      expect(context.fear()).toBe(4);
    });

    it('is not asked for while a save is on its way, so that no answer is older than the save', () => {
      open();
      context.setFear(4);
      vi.advanceTimersByTime(6_000);
      const save = httpMock.expectOne(`${CAMPAIGN_URL}/fear`);
      noCheck();

      save.flush(campaign({ fear: 4 }));
      theCheck().flush(campaign({ fear: 4 }));
      expect(context.fear()).toBe(4);
    });

    it('keeps a change that could not be saved', () => {
      open();
      context.setFear(4);
      refuse(httpMock.expectOne(`${CAMPAIGN_URL}/fear`), 500);
      vi.advanceTimersByTime(4_000);
      theCheck().flush(campaign({ fear: 9 }));

      expect(context.fear()).toBe(4);
      expect(context.fearFailed()).toBe(true);
    });
  });

  describe('notes', () => {
    it('offers what another GM saved', () => {
      open();
      vi.advanceTimersByTime(4_000);
      theCheck().flush(campaign({ gmNotes: 'theirs', gmNotesVersion: 2 }));

      expect(notes.newer()?.text).toBe('theirs');
    });

    it('keeps text typed while an older answer is on its way', () => {
      open();
      vi.advanceTimersByTime(4_000);
      const slow = theCheck();
      notes.type('typed');
      vi.advanceTimersByTime(3_000);
      slow.flush(campaign());
      httpMock.expectOne(`${CAMPAIGN_URL}/gm-notes`).flush(campaign({ gmNotes: 'typed', gmNotesVersion: 2 }));

      expect(notes.text()).toBe('typed');
      expect(notes.newer()).toBeNull();
      sheetIds();
    });
  });

  describe('sheets', () => {
    const party = (dates: string[]) => campaign({ playerCharacters: dates.map((date, i) => member(42 + i, date)) });

    it('loads only the one that changed', () => {
      open(party(['monday', 'monday']));
      vi.advanceTimersByTime(4_000);
      theCheck().flush(party(['monday', 'tuesday']));

      expect(sheetIds()).toEqual([43]);
    });

    it('loads one that joined', () => {
      open(party(['monday']));
      vi.advanceTimersByTime(4_000);
      theCheck().flush(party(['monday', 'monday']));

      expect(sheetIds()).toEqual([43]);
    });

    it('loads none when nothing changed', () => {
      open();
      vi.advanceTimersByTime(4_000);
      theCheck().flush(campaign());

      expect(sheetIds()).toEqual([]);
    });
  });

  describe('Check now', () => {
    it('asks at once, loads every sheet, and then waits 4 seconds again', () => {
      open();
      vi.advanceTimersByTime(2_000);
      live.checkNow();
      theCheck().flush(campaign());
      expect(live.checkingNow()).toBe(true);
      expect(sheetIds()).toEqual([42]);
      expect(live.checkingNow()).toBe(false);

      vi.advanceTimersByTime(3_999);
      noCheck();
      vi.advanceTimersByTime(1);
      theCheck().flush(campaign());
      expect(sheetIds()).toEqual([]);
    });

    it('loads every sheet with the answer of a check that is already on its way', () => {
      open();
      vi.advanceTimersByTime(4_000);
      live.checkNow();
      theCheck().flush(campaign());

      expect(sheetIds()).toEqual([42]);
    });

    it('is over when the check fails, and may be pressed again', () => {
      open();
      live.checkNow();
      refuse(theCheck(), 500);
      expect(live.checkingNow()).toBe(false);

      live.checkNow();
      expect(checks()).toHaveLength(1);
    });
  });
});
