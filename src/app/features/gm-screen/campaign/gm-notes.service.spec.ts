import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, createEnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { ANSWER_TIMEOUT_MS } from '../../../shared/utils/save-queue';
import { UnsavedChanges } from '../../../shared/services/unsaved-changes.service';
import { GmNotes, NOTES_MAX } from './gm-notes.service';
import { GmScreenContext } from './gm-screen-context.service';

const CAMPAIGN_URL = 'http://localhost:8080/api/dh/campaigns/7';
const NOTES_URL = `${CAMPAIGN_URL}/gm-notes`;

function campaign(gmNotes: string, gmNotesVersion: number): CampaignResponse {
  return {
    id: 7, name: 'The Hollow Road', creatorId: 1, gameMasterIds: [1], playerIds: [], pendingCharacterSheetIds: [],
    playerCharacterIds: [], nonPlayerCharacterIds: [], fear: 0, gmNotes, gmNotesVersion, isEnded: false,
    createdAt: '', lastModifiedAt: '',
  };
}

describe('GmNotes', () => {
  let httpMock: HttpTestingController;
  let notes: GmNotes;
  const user = signal<{ id: number } | null>({ id: 1 });

  /** A new page, as after a reload. The device keeps what it has. */
  function openPage(stored: CampaignResponse): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), GmScreenContext, GmNotes,
        { provide: AuthService, useValue: { user } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    notes = TestBed.inject(GmNotes);
    TestBed.inject(GmScreenContext).setCampaign(stored);
    notes.open(stored);
  }

  function typeAndPause(text: string): void {
    notes.type(text);
    vi.advanceTimersByTime(800);
  }

  const sent = (): TestRequest => httpMock.expectOne(NOTES_URL);
  const refuse = (request: TestRequest, status: number) => request.flush('no', { status, statusText: 'Refused' });
  const loseAnswer = (request: TestRequest) => request.error(new ProgressEvent('error'));

  /** Another GM saved first, and the page has loaded their text. */
  function changeElsewhere(typed: string, theirs = 'theirs'): void {
    typeAndPause(typed);
    refuse(sent(), 409);
    httpMock.expectOne(CAMPAIGN_URL).flush(campaign(theirs, 5));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    user.set({ id: 1 });
    openPage(campaign('start', 3));
  });

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  describe('saving', () => {
    it('sends one save after a pause, with the version the text started from', () => {
      notes.type('a');
      notes.type('ab');
      vi.advanceTimersByTime(799);
      httpMock.expectNone(NOTES_URL);
      vi.advanceTimersByTime(1);

      const request = sent();
      expect(request.request.body).toEqual({ gmNotes: 'ab', gmNotesVersion: 3 });
      request.flush(campaign('ab', 4));
      expect(notes.status()).toBe('saved');
    });

    it('sends at once when asked, and not a second time after the pause', () => {
      notes.type('ab');
      notes.save();
      vi.advanceTimersByTime(800);

      sent().flush(campaign('ab', 4));
    });

    it('sends nothing when nothing was typed', () => {
      notes.save();

      expect(notes.status()).toBe('saved');
    });

    it('keeps what is typed during a save, and saves it with the new version', () => {
      typeAndPause('one');
      const first = sent();
      typeAndPause('one two');
      first.flush(campaign('one', 4));

      expect(notes.text()).toBe('one two');
      const second = sent();
      expect(second.request.body).toEqual({ gmNotes: 'one two', gmNotesVersion: 4 });
      second.flush(campaign('one two', 5));
    });

    it('keeps the text as typed when the server tidies it', () => {
      typeAndPause('HP < 5');
      sent().flush(campaign('HP &lt; 5', 4));

      expect(notes.text()).toBe('HP < 5');
      expect(notes.status()).toBe('saved');
    });

    it('saves when the tab is hidden', () => {
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      notes.type('ab');
      document.dispatchEvent(new Event('visibilitychange'));

      sent().flush(campaign('ab', 4));
    });

    it('saves when the GM leaves right after typing', () => {
      notes.type('typed');
      notes.ngOnDestroy();

      const request = sent();
      expect(request.request.body).toEqual({ gmNotes: 'typed', gmNotesVersion: 3 });
      request.flush(campaign('typed', 4));
      expect(localStorage.length).toBe(0);
    });

    it('saves everything when the GM leaves with a save on its way', () => {
      typeAndPause('one');
      const first = sent();
      notes.type('one two');
      notes.ngOnDestroy();
      first.flush(campaign('one', 4));

      sent().flush(campaign('one two', 5));
      expect(localStorage.length).toBe(0);
    });

    it('sends nothing that is too long, and cuts nothing off', () => {
      typeAndPause('x'.repeat(NOTES_MAX + 3));

      expect(notes.tooLongBy()).toBe(3);
      expect(notes.text()).toHaveLength(NOTES_MAX + 3);
      httpMock.expectNone(NOTES_URL);
    });
  });

  describe('newer notes from a check', () => {
    it('are offered, and shown when asked for', () => {
      notes.takeIn(campaign('theirs', 4));
      expect(notes.text()).toBe('start');
      expect(notes.newer()).toEqual({ text: 'theirs', version: 4 });

      notes.showNewer();
      expect(notes.text()).toBe('theirs');
      expect(notes.newer()).toBeNull();
      expect(notes.cameFromElsewhere()).toBe(true);
    });

    it('are what the next save starts from', () => {
      notes.takeIn(campaign('theirs', 4));
      notes.showNewer();
      typeAndPause('theirs and mine');

      expect(notes.cameFromElsewhere()).toBe(false);
      const request = sent();
      expect(request.request.body).toEqual({ gmNotes: 'theirs and mine', gmNotesVersion: 4 });
      request.flush(campaign('theirs and mine', 5));
    });

    it.each([2, 3])('are not newer with version %i', version => {
      notes.takeIn(campaign('old', version));

      expect(notes.newer()).toBeNull();
    });

    it('leave typed text alone, and the save asks the GM', () => {
      notes.type('typed');
      notes.takeIn(campaign('theirs', 4));
      notes.showNewer();
      expect(notes.text()).toBe('typed');
      expect(notes.newer()).toBeNull();

      vi.advanceTimersByTime(800);
      refuse(sent(), 409);
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign('theirs', 4));
      expect(notes.status()).toBe('changed');
      expect(notes.text()).toBe('typed');
    });

    it('are not shown once the GM types after they were offered', () => {
      notes.takeIn(campaign('theirs', 4));
      notes.type('typed');
      notes.showNewer();

      expect(notes.newer()).toBeNull();
      expect(notes.text()).toBe('typed');
      vi.advanceTimersByTime(800);
      const request = sent();
      expect(request.request.body).toEqual({ gmNotes: 'typed', gmNotesVersion: 3 });
      request.flush(campaign('typed', 5));
    });

    it.each(['failed', 'unanswered'])('leave text alone whose save %s', kind => {
      typeAndPause('typed');
      if (kind === 'failed') refuse(sent(), 500);
      else loseAnswer(sent());
      notes.takeIn(campaign('theirs', 4));

      expect(notes.newer()).toBeNull();
      expect(notes.text()).toBe('typed');
      expect(notes.status()).toBe('failed');
    });

    it('make the GM choose again, also about a text that another tab once took over from here', () => {
      typeAndPause('one');
      refuse(sent(), 401);
      // The GM signs in in another tab, which takes over the copy and saves it.
      localStorage.clear();
      typeAndPause('one two');
      refuse(sent(), 409);
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign('one', 4));
      sent().flush(campaign('one two', 5));
      notes.takeIn(campaign('theirs', 6));
      notes.showNewer();

      typeAndPause('theirs and mine');
      refuse(sent(), 409);
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign('one', 7));
      expect(notes.status()).toBe('changed');
    });

    it('are nothing to show when only spaces at the end differ', () => {
      notes.takeIn(campaign('start  ', 4));
      expect(notes.newer()).toBeNull();
      expect(notes.text()).toBe('start');

      typeAndPause('start typed');
      const request = sent();
      expect(request.request.body).toEqual({ gmNotes: 'start typed', gmNotesVersion: 4 });
      request.flush(campaign('start typed', 5));
    });
  });

  describe('a failed save', () => {
    it.each([400, 401, 403, 500])('keeps the text after a %i, and saves it on a retry', status => {
      typeAndPause('typed');
      refuse(sent(), status);
      expect(notes.text()).toBe('typed');
      expect(notes.status()).toBe('failed');

      notes.retry();
      sent().flush(campaign('typed', 4));
      expect(notes.status()).toBe('saved');
    });

    it('says why, when the server refused it', () => {
      typeAndPause('typed');
      refuse(sent(), 401);

      expect(notes.refusedBecause()).toBe('you are signed out');
    });

    it('counts a missing answer as a failure', () => {
      typeAndPause('typed');
      sent();
      vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

      expect(notes.status()).toBe('failed');
      expect(notes.text()).toBe('typed');
    });

    it('sends a text without an answer again before a newer one', () => {
      typeAndPause('one');
      loseAnswer(sent());
      typeAndPause('one two');

      const repeat = sent();
      expect(repeat.request.body).toEqual({ gmNotes: 'one', gmNotesVersion: 3 });
      repeat.flush(campaign('one', 4));
      const newer = sent();
      expect(newer.request.body).toEqual({ gmNotes: 'one two', gmNotesVersion: 4 });
      newer.flush(campaign('one two', 5));
      expect(notes.status()).toBe('saved');
    });

    it('does not send a refused text again', () => {
      typeAndPause('one');
      refuse(sent(), 400);
      typeAndPause('two');

      const request = sent();
      expect(request.request.body.gmNotes).toBe('two');
      request.flush(campaign('two', 4));
    });

    it('still undoes a text without an answer when the GM types the old one back', () => {
      typeAndPause('one');
      loseAnswer(sent());
      typeAndPause('start');

      sent().flush(campaign('one', 4));
      const undo = sent();
      expect(undo.request.body).toEqual({ gmNotes: 'start', gmNotesVersion: 4 });
      undo.flush(campaign('start', 5));
    });

    it('is over when the GM takes the refused change back', () => {
      typeAndPause('one');
      refuse(sent(), 400);
      typeAndPause('start');

      expect(notes.status()).toBe('saved');
      expect(localStorage.length).toBe(0);
    });
  });

  describe('notes changed somewhere else', () => {
    it('keeps the text, shows the other one and sends nothing more', () => {
      changeElsewhere('mine');
      typeAndPause('mine too');
      notes.save();

      expect(notes.text()).toBe('mine too');
      expect(notes.status()).toBe('changed');
      expect(notes.theirs()).toEqual({ text: 'theirs', version: 5 });
      httpMock.expectNone(NOTES_URL);
    });

    it('drops a newer save that was waiting', () => {
      typeAndPause('mine');
      const first = sent();
      typeAndPause('mine too');
      refuse(first, 409);

      httpMock.expectNone(NOTES_URL);
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign('theirs', 5));
      expect(notes.text()).toBe('mine too');
    });

    it('keeps both, with the GM’s own text below', () => {
      changeElsewhere('mine');
      notes.keepBoth();

      const request = sent();
      expect(request.request.body).toEqual({ gmNotes: 'theirs\n\n---\n\nmine', gmNotesVersion: 5 });
      request.flush(campaign('theirs\n\n---\n\nmine', 6));
      expect(notes.status()).toBe('saved');
    });

    it('asks again when the notes changed once more', () => {
      changeElsewhere('mine');
      notes.keepBoth();
      refuse(sent(), 409);
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign('theirs again', 6));

      expect(notes.status()).toBe('changed');
      expect(notes.text()).toContain('mine');
    });

    it('takes theirs without sending anything', () => {
      changeElsewhere('mine');
      notes.useTheirs();

      expect(notes.text()).toBe('theirs');
      expect(notes.status()).toBe('saved');
      expect(localStorage.length).toBe(0);
    });

    it('asks nothing when the other text is the one on screen, apart from how lines end', () => {
      changeElsewhere('one\ntwo', 'one  \r\ntwo\n');

      expect(notes.status()).toBe('saved');
      expect(notes.theirs()).toBeNull();
      expect(notes.text()).toBe('one\ntwo');
      typeAndPause('one\ntwo\nthree');
      const request = sent();
      expect(request.request.body.gmNotesVersion).toBe(5);
      request.flush(campaign('one\ntwo\nthree', 6));
    });

    it('asks nothing when another tab saved the text from here, and saves what was typed since', () => {
      typeAndPause('one');
      refuse(sent(), 401);
      // The GM signs in in another tab, which takes over the copy.
      localStorage.clear();
      changeElsewhere('one two', 'one');

      const request = sent();
      expect(request.request.body).toEqual({ gmNotes: 'one two', gmNotesVersion: 5 });
      request.flush(campaign('one two', 6));
      expect(notes.status()).toBe('saved');
    });

    it('can be tried again when the other text did not load', () => {
      typeAndPause('mine');
      refuse(sent(), 409);
      refuse(httpMock.expectOne(CAMPAIGN_URL), 500);
      expect(notes.status()).toBe('failed');

      notes.retry();
      refuse(sent(), 409);
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign('theirs', 5));
      expect(notes.status()).toBe('changed');
    });
  });

  describe('leaving and coming back in the same tab', () => {
    /** The page that is left goes on saving. Coming back makes a new page beside it. */
    function leave(): void {
      notes.ngOnDestroy();
    }

    function comeBack(stored: CampaignResponse): EnvironmentInjector {
      const page = createEnvironmentInjector([GmScreenContext, GmNotes], TestBed.inject(EnvironmentInjector));
      notes = page.get(GmNotes);
      page.get(GmScreenContext).setCampaign(stored);
      notes.open(stored);
      return page;
    }

    const bothSent = () => httpMock.match(NOTES_URL).filter(request => !request.cancelled);

    function leaveWithOneOnItsWay(): TestRequest {
      typeAndPause('one');
      const onItsWay = sent();
      notes.type('one two');
      leave();
      return onItsWay;
    }

    it('lets the new page save, and the old one stops when its answer comes last', () => {
      const old = leaveWithOneOnItsWay();
      comeBack(campaign('start', 3));
      expect(notes.text()).toBe('one two');
      typeAndPause('one two three');

      const repeat = sent();
      expect(repeat.request.body).toEqual({ gmNotes: 'one', gmNotesVersion: 3 });
      repeat.flush(campaign('one', 4));
      sent().flush(campaign('one two three', 5));
      old.flush(campaign('one', 4));

      expect(bothSent()).toEqual([]);
      expect(notes.status()).toBe('saved');
      expect(localStorage.length).toBe(0);
    });

    it('does the same when the old answer comes first', () => {
      const old = leaveWithOneOnItsWay();
      comeBack(campaign('start', 3));
      old.flush(campaign('one', 4));

      const repeat = sent();
      repeat.flush(campaign('one', 4));
      const rest = sent();
      expect(rest.request.body).toEqual({ gmNotes: 'one two', gmNotesVersion: 4 });
      rest.flush(campaign('one two', 5));
      expect(localStorage.length).toBe(0);
    });

    it('sends nothing that still waited on the old page', () => {
      typeAndPause('one');
      const onItsWay = sent();
      typeAndPause('one two');
      leave();
      comeBack(campaign('start', 3));
      onItsWay.flush(campaign('one', 4));

      sent().flush(campaign('one', 4));
      sent().flush(campaign('one two', 5));
      expect(bothSent()).toEqual([]);
    });

    it('leaves no question and no copy when the old save is refused', () => {
      const old = leaveWithOneOnItsWay();
      comeBack(campaign('start', 3));
      sent().flush(campaign('one', 4));
      sent().flush(campaign('one two', 5));
      refuse(old, 409);
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign('one two', 5));

      expect(notes.status()).toBe('saved');
      expect(localStorage.length).toBe(0);
    });

    it('still sends the notes of the new page when the old save is refused and Fear made both share a queue', () => {
      const before = comeBack(campaign('start', 3));
      typeAndPause('one');
      const old = sent();
      before.get(GmScreenContext).setFear(1);
      before.destroy();
      comeBack(campaign('start', 3));
      notes.type('one two');
      refuse(old, 409);
      httpMock.expectOne(`${CAMPAIGN_URL}/fear`).flush(campaign('theirs', 5));

      refuse(sent(), 409);
      // Each page looks at the other text.
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign('theirs', 5));
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign('theirs', 5));
      expect(notes.status()).toBe('changed');
      expect(notes.theirs()?.text).toBe('theirs');
      expect(notes.text()).toBe('one two');
    });

    it('does not go back to older notes when the campaign was read before the last save', () => {
      typeAndPause('one');
      leave();
      sent().flush(campaign('one', 4));
      comeBack(campaign('start', 3));

      expect(notes.text()).toBe('one');
      typeAndPause('one two');
      const request = sent();
      expect(request.request.body.gmNotesVersion).toBe(4);
      request.flush(campaign('one two', 5));
    });

    it('shows what another GM saved after that', () => {
      typeAndPause('one');
      leave();
      sent().flush(campaign('one', 4));
      comeBack(campaign('theirs', 5));

      expect(notes.text()).toBe('theirs');
    });

    it('still undoes a save that was on its way when the GM typed the old text back', () => {
      typeAndPause('one');
      const old = sent();
      notes.type('start');
      leave();
      comeBack(campaign('start', 3));
      old.flush(campaign('one', 4));

      sent().flush(campaign('one', 4));
      const undo = sent();
      expect(undo.request.body).toEqual({ gmNotes: 'start', gmNotesVersion: 4 });
      undo.flush(campaign('start', 5));
    });

    it('works the same when the device cannot keep a copy', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
      const old = leaveWithOneOnItsWay();
      comeBack(campaign('start', 3));
      expect(notes.text()).toBe('one two');
      old.flush(campaign('one', 4));

      sent().flush(campaign('one', 4));
      sent().flush(campaign('one two', 5));
      expect(bothSent()).toEqual([]);
      expect(notes.status()).toBe('saved');
    });
  });

  describe('the copy on the device', () => {
    it('is there from the first letter until the server confirms the text', () => {
      notes.type('t');
      expect(localStorage.length).toBe(1);
      vi.advanceTimersByTime(800);
      expect(localStorage.length).toBe(1);

      sent().flush(campaign('t', 4));
      expect(localStorage.length).toBe(0);
    });

    it('comes back after a reload and is saved', () => {
      notes.type('typed');
      openPage(campaign('start', 3));

      expect(notes.text()).toBe('typed');
      const request = sent();
      expect(request.request.body).toEqual({ gmNotes: 'typed', gmNotesVersion: 3 });
      request.flush(campaign('typed', 4));
      expect(localStorage.length).toBe(0);
    });

    it('keeps the version it started from, so newer notes are not overwritten', () => {
      notes.type('typed');
      openPage(campaign('newer', 9));

      const request = sent();
      expect(request.request.body.gmNotesVersion).toBe(3);
      refuse(request, 409);
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign('newer', 9));
      expect(notes.text()).toBe('typed');
      expect(notes.theirs()?.text).toBe('newer');
    });

    it('remembers a text without an answer, so the GM’s own save is not taken for someone else’s', () => {
      typeAndPause('one');
      loseAnswer(sent());
      notes.type('one two');
      openPage(campaign('one, tidied', 4));

      const repeat = sent();
      expect(repeat.request.body).toEqual({ gmNotes: 'one', gmNotesVersion: 3 });
      repeat.flush(campaign('one, tidied', 4));
      sent().flush(campaign('one two', 5));
      expect(notes.status()).toBe('saved');
    });

    it('is dropped without a save when the server already has that text', () => {
      notes.type('typed');
      openPage(campaign('typed', 4));

      expect(notes.status()).toBe('saved');
      expect(localStorage.length).toBe(0);
    });

    it('brings back the text of two pages', () => {
      localStorage.setItem('gm-notes:1:7:0', JSON.stringify({ text: 'first', version: 2, unanswered: null }));
      localStorage.setItem('gm-notes:1:7:1', JSON.stringify({ text: 'second', version: 3, unanswered: null }));
      openPage(campaign('start', 3));

      const request = sent();
      expect(request.request.body).toEqual({ gmNotes: 'first\n\n---\n\nsecond', gmNotesVersion: 2 });
      refuse(request, 500);
    });

    it('is not shown to someone else on the same computer', () => {
      notes.type('secret');
      user.set({ id: 2 });
      openPage(campaign('start', 3));

      expect(notes.text()).toBe('start');
      httpMock.expectNone(NOTES_URL);
    });

    it('is not needed for saving, but the page then says the text could be lost', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
      typeAndPause('typed');
      expect(notes.wouldBeLost()).toBe(true);

      sent().flush(campaign('typed', 4));
      expect(notes.status()).toBe('saved');
      expect(notes.wouldBeLost()).toBe(false);
    });
  });

  describe('for a GM who signs out', () => {
    const changes = () => TestBed.inject(UnsavedChanges);

    it('sends what is being typed at once, and only once', () => {
      notes.type('typed');
      expect(changes().isSaving()).toBe(true);

      notes.saveTyped();
      notes.saveTyped();
      sent().flush(campaign('typed', 4));

      expect(changes().isSaving()).toBe(false);
    });

    it('does not try a failed save again by itself, and does not call the notes lost: the device has them', () => {
      typeAndPause('typed');
      refuse(sent(), 500);

      notes.saveTyped();

      httpMock.expectNone(NOTES_URL);
      expect(changes().isSaving()).toBe(false);
      expect(changes().text()).toBe('');
    });

    it('names notes that the device could not keep', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
      typeAndPause('typed');
      refuse(sent(), 500);

      expect(changes().text()).toBe('Notes');
    });

    it('is not saving a text that is too long', () => {
      notes.type('x'.repeat(NOTES_MAX + 1));

      expect(changes().isSaving()).toBe(false);
    });
  });
});
