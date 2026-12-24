import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { CountdownResponse, CreateCountdownRequest } from '../../../shared/models/countdown-api.model';
import { UnsavedChanges } from '../../../shared/services/unsaved-changes.service';
import { ANSWER_TIMEOUT_MS } from '../../../shared/utils/save-queue';
import { CampaignCountdowns } from './campaign-countdowns.service';
import { GmScreenContext } from './gm-screen-context.service';

const BASE_URL = 'http://localhost:8080/api/dh/countdowns';
const LIST_URL = `${BASE_URL}?campaignId=7`;

function countdown(overrides: Partial<CountdownResponse> = {}): CountdownResponse {
  return {
    id: 1, campaignId: 7, name: 'The ritual completes', type: 'CONSEQUENCE', loopBehavior: 'NONE',
    startingValue: 8, currentValue: 8, displayOrder: 0, createdAt: '', lastModifiedAt: '', ...overrides,
  };
}

describe('CampaignCountdowns', () => {
  let tracker: CampaignCountdowns;
  let httpMock: HttpTestingController;

  const values = () => tracker.countdowns().map(({ currentValue }) => currentValue);
  const list = () => httpMock.expectOne(LIST_URL);
  const valueOf = (id: number) => httpMock.expectOne(`${BASE_URL}/${id}/value`);
  const fail = (request: TestRequest, status = 500) => request.flush('boom', { status, statusText: 'Error' });

  function load(...countdowns: CountdownResponse[]): void {
    list().flush(countdowns);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), GmScreenContext, CampaignCountdowns],
    });
    TestBed.inject(GmScreenContext).setCampaign({ id: 7, fear: 0 } as CampaignResponse);
    httpMock = TestBed.inject(HttpTestingController);
    tracker = TestBed.inject(CampaignCountdowns);
    TestBed.tick();
  });

  afterEach(() => httpMock.verify());

  describe('ticking', () => {
    it('shows the value at once and sends only the last one that waited', () => {
      load(countdown());
      tracker.setValue(1, 7);
      const first = valueOf(1);
      tracker.setValue(1, 6);
      tracker.setValue(1, 5);
      first.flush(countdown({ currentValue: 7 }));

      expect(values()).toEqual([5]);
      const last = valueOf(1);
      expect(last.request.body).toEqual({ currentValue: 5 });
      last.flush(countdown({ currentValue: 5 }));
      expect(values()).toEqual([5]);
    });

    it('does not send a value that waits under another login', () => {
      load(countdown());
      tracker.setValue(1, 7);
      const first = valueOf(1);
      tracker.setValue(1, 6);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (TestBed.inject(AuthService) as any)['currentUser'].set({ id: 2 });
      first.flush(countdown({ currentValue: 7 }));

      httpMock.expectNone(`${BASE_URL}/1/value`);
      expect(tracker.failures().get(1)).toBe('save');
    });

    it('does not make one countdown wait for another', () => {
      load(countdown(), countdown({ id: 2 }));
      tracker.setValue(1, 7);
      tracker.setValue(2, 6);

      const [first, second] = [valueOf(1), valueOf(2)];
      second.flush(countdown({ id: 2, currentValue: 6 }));
      first.flush(countdown({ currentValue: 7 }));
      expect(values()).toEqual([7, 6]);
    });

    it('sends nothing beyond 0 or the start', () => {
      load(countdown({ currentValue: 0 }), countdown({ id: 2 }));
      tracker.setValue(1, -1);
      tracker.setValue(2, 9);

      expect(values()).toEqual([0, 8]);
    });

    it('takes over the value a countdown looped to', () => {
      load(countdown({ currentValue: 1, startingValue: 3, loopBehavior: 'LOOP' }));
      tracker.setValue(1, 0);
      valueOf(1).flush(countdown({ currentValue: 3, startingValue: 3, loopBehavior: 'LOOP' }));

      expect(values()).toEqual([3]);
    });

    it('still sends a value that waits when the page is left', () => {
      load(countdown());
      const page = createEnvironmentInjector([CampaignCountdowns], TestBed.inject(EnvironmentInjector));
      const leaving = page.get(CampaignCountdowns);
      TestBed.tick();
      load(countdown());
      leaving.setValue(1, 7);
      const first = valueOf(1);
      leaving.setValue(1, 6);
      page.destroy();
      first.flush(countdown({ currentValue: 7 }));

      valueOf(1).flush(countdown({ currentValue: 6 }));
    });
  });

  describe('coming back to a campaign whose last page is still saving', () => {
    /** A page of its own, for a campaign of its own. */
    function openPage(campaignId: number): { page: EnvironmentInjector; countdowns: CampaignCountdowns } {
      const page = createEnvironmentInjector([GmScreenContext, CampaignCountdowns], TestBed.inject(EnvironmentInjector));
      page.get(GmScreenContext).setCampaign({ id: campaignId, fear: 0 } as CampaignResponse);
      const countdowns = page.get(CampaignCountdowns);
      TestBed.tick();
      return { page, countdowns };
    }

    beforeEach(() => {
      vi.useFakeTimers();
      load();
    });

    afterEach(() => vi.useRealTimers());

    const shown = (countdowns: CampaignCountdowns) => countdowns.countdowns().map(({ currentValue }) => currentValue);

    /** Two ticks: the first is on its way, the second waits behind it. */
    function leaveWhileSaving(): TestRequest {
      const left = openPage(7);
      load(countdown());
      left.countdowns.setValue(1, 7);
      const first = valueOf(1);
      left.countdowns.setValue(1, 5);
      left.page.destroy();
      return first;
    }

    it('shows the values of that page at once, counts on from them, and loads the list when it is done', () => {
      const first = leaveWhileSaving();
      const { countdowns } = openPage(7);
      expect(countdowns.loading()).toBe(false);
      expect(shown(countdowns)).toEqual([5]);

      countdowns.change(1, -1);
      first.flush(countdown({ currentValue: 7 }));
      const last = valueOf(1);
      expect(last.request.body).toEqual({ currentValue: 4 });
      last.flush(countdown({ currentValue: 4 }));
      vi.advanceTimersByTime(50);
      load(countdown({ currentValue: 4, name: 'Renamed' }));

      expect(shown(countdowns)).toEqual([4]);
      expect(countdowns.countdowns()[0].name).toBe('Renamed');
    });

    it('shows the values even if a save of that page never gets an answer, and then says that it failed', () => {
      leaveWhileSaving();
      const { countdowns } = openPage(7);
      expect(shown(countdowns)).toEqual([5]);

      vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
      fail(valueOf(1));
      vi.advanceTimersByTime(50);
      load(countdown());

      expect(shown(countdowns)).toEqual([5]);
      expect(countdowns.failures().get(1)).toBe('save');
    });

    it('loads the list of another campaign at once', () => {
      const left = openPage(7);
      load(countdown());
      left.countdowns.setValue(1, 7);
      left.page.destroy();

      openPage(8);

      httpMock.expectOne(`${BASE_URL}?campaignId=8`).flush([]);
      valueOf(1).flush(countdown({ currentValue: 7 }));
    });
  });

  describe('a failed tick', () => {
    it('keeps the value, says so, and saves it on a retry', () => {
      load(countdown());
      tracker.setValue(1, 7);
      fail(valueOf(1));
      expect(values()).toEqual([7]);
      expect(tracker.failures().get(1)).toBe('save');

      tracker.retry(1);
      const request = valueOf(1);
      expect(request.request.body).toEqual({ currentValue: 7 });
      request.flush(countdown({ currentValue: 7 }));
      expect(tracker.failures().size).toBe(0);
    });

    it('loads the list again when another GM deleted the countdown', () => {
      load(countdown(), countdown({ id: 2 }));
      tracker.setValue(1, 7);
      fail(valueOf(1), 404);
      load(countdown({ id: 2 }));

      expect(tracker.countdowns().map(({ id }) => id)).toEqual([2]);
    });

    describe('to 0 on a countdown that loops', () => {
      const looping = countdown({ currentValue: 1, startingValue: 3, loopBehavior: 'LOOP_INCREASING' });

      beforeEach(() => {
        load(looping);
        tracker.setValue(1, 0);
        fail(valueOf(1));
        tracker.retry(1);
      });

      it('is not sent again when it had looped after all', () => {
        load({ ...looping, currentValue: 4, startingValue: 4 });

        expect(values()).toEqual([4]);
        expect(tracker.failures().size).toBe(0);
      });

      it('is sent again when nothing had changed', () => {
        load(looping);

        const request = valueOf(1);
        expect(request.request.body).toEqual({ currentValue: 0 });
        request.flush({ ...looping, currentValue: 4, startingValue: 4 });
        expect(values()).toEqual([4]);
      });

      it('gives way to a value the GM sets in the meantime', () => {
        const slow = list();
        tracker.setValue(1, 2);
        slow.flush([looping]);

        const request = valueOf(1);
        expect(request.request.body).toEqual({ currentValue: 2 });
        request.flush({ ...looping, currentValue: 2 });
      });

      it('waits for another try when the list could not be loaded', () => {
        fail(list());

        expect(values()).toEqual([0]);
        expect(tracker.failures().get(1)).toBe('save');
      });
    });
  });

  describe('reaching zero', () => {
    const note = 'The tower door seals.';
    const ending = countdown({ currentValue: 1, note });
    const looping = countdown({ currentValue: 1, startingValue: 3, loopBehavior: 'LOOP', note });
    const texts = () => tracker.notices().map(({ text }) => text);

    it('says so at once, with what happens then', () => {
      load(ending);
      tracker.setValue(1, 0);

      expect(texts()).toEqual(['The ritual completes reached zero. The tower door seals.']);
      valueOf(1).flush({ ...ending, currentValue: 0 });
      expect(texts()).toHaveLength(1);
    });

    it('takes it back when the GM undoes the tick', () => {
      load(ending);
      tracker.setValue(1, 0);
      valueOf(1).flush({ ...ending, currentValue: 0 });
      tracker.setValue(1, 1);

      expect(texts()).toEqual([]);
      valueOf(1).flush(ending);
    });

    it('says that a loop fired once the server has started it over', () => {
      load(looping);
      tracker.setValue(1, 0);
      expect(texts()).toEqual([]);

      valueOf(1).flush({ ...looping, currentValue: 3 });
      expect(texts()).toEqual(['The ritual completes reached zero and starts again at 3. The tower door seals.']);
    });

    it('keeps saying so while the new round is ticked down', () => {
      load(looping);
      tracker.setValue(1, 0);
      valueOf(1).flush({ ...looping, currentValue: 3 });
      tracker.setValue(1, 2);
      valueOf(1).flush({ ...looping, currentValue: 2 });

      expect(texts()).toHaveLength(1);
    });

    it('says when a shrinking loop has run out', () => {
      const shrinking = countdown({ currentValue: 1, startingValue: 1, loopBehavior: 'LOOP_DECREASING' });
      load(shrinking);
      tracker.setValue(1, 0);
      valueOf(1).flush({ ...shrinking, currentValue: 0, startingValue: 0 });

      expect(texts()).toEqual(['The ritual completes reached zero for the last time.']);
    });

    it('says nothing when a loop was undone before it was saved', () => {
      load(looping);
      tracker.setValue(1, 0);
      const zero = valueOf(1);
      tracker.setValue(1, 1);
      zero.flush({ ...looping, currentValue: 3 });

      expect(texts()).toEqual([]);
      valueOf(1).flush(looping);
    });

    it('says so when a tick that seemed to fail had fired after all', () => {
      load(looping);
      tracker.setValue(1, 0);
      fail(valueOf(1));
      tracker.retry(1);
      load({ ...looping, currentValue: 3 });

      expect(texts()).toHaveLength(1);
    });

    it('says nothing about one that was at zero already, or that another GM brought there', () => {
      load(countdown({ currentValue: 0 }));
      tracker.reload();
      load(countdown({ currentValue: 0 }), countdown({ id: 2, currentValue: 0 }));

      expect(texts()).toEqual([]);
    });

    it('keeps every one until the GM has seen it, newest first', () => {
      load(ending, countdown({ id: 2, name: 'Fog', currentValue: 1 }));
      tracker.setValue(1, 0);
      tracker.setValue(2, 0);
      valueOf(1).flush({ ...ending, currentValue: 0 });
      valueOf(2).flush(countdown({ id: 2, name: 'Fog', currentValue: 0 }));
      expect(texts()).toEqual(['Fog reached zero.', 'The ritual completes reached zero. The tower door seals.']);

      tracker.dismissNotice(2);
      expect(tracker.notices().map(({ id }) => id)).toEqual([1]);
    });

    it('drops it together with the countdown', () => {
      load(ending);
      tracker.setValue(1, 0);
      valueOf(1).flush({ ...ending, currentValue: 0 });
      tracker.remove(1);
      httpMock.expectOne(`${BASE_URL}/1`).flush(null);

      expect(texts()).toEqual([]);
    });
  });

  describe('editing', () => {
    const request = { name: 'Third Toll', type: 'STANDARD', loopBehavior: 'NONE', startingValue: 5, note: 'Water rises.' } as const;
    const edit = () => httpMock.expectOne(r => r.method === 'PUT' && r.url === `${BASE_URL}/1`);

    it('takes over what the server saved', () => {
      load(countdown());
      tracker.edit(1, request).subscribe();
      const put = edit();
      expect(put.request.body).toEqual(request);
      put.flush(countdown({ ...request, currentValue: 5 }));

      expect(tracker.countdowns()[0]).toMatchObject({ ...request, currentValue: 5 });
    });

    it('waits for a tick on its way, and keeps one made meanwhile within the new size', () => {
      load(countdown());
      tracker.setValue(1, 7);
      tracker.edit(1, request).subscribe();
      httpMock.expectNone(r => r.method === 'PUT');
      valueOf(1).flush(countdown({ currentValue: 7 }));
      tracker.setValue(1, 6);
      edit().flush(countdown({ ...request, currentValue: 5 }));

      expect(tracker.countdowns()[0]).toMatchObject({ name: 'Third Toll', currentValue: 5 });
      valueOf(1).flush(countdown({ ...request, currentValue: 5 }));
    });

    it('is not undone by a list that was on its way', () => {
      load(countdown());
      tracker.reload();
      const slow = list();
      tracker.edit(1, request).subscribe();
      edit().flush(countdown({ ...request }));
      slow.flush([countdown()]);

      expect(tracker.countdowns()[0].name).toBe('Third Toll');
    });

    it('leaves the countdown as it was when it fails', () => {
      load(countdown());
      let failed = false;
      tracker.edit(1, request).subscribe({ error: () => (failed = true) });
      fail(edit());

      expect(failed).toBe(true);
      expect(tracker.countdowns()[0].name).toBe('The ritual completes');
    });
  });

  it('says that another GM deleted the countdown', () => {
    load(countdown());
    tracker.setValue(1, 7);
    fail(valueOf(1), 404);
    load();

    expect(tracker.notices().map(({ text }) => text)).toEqual(['The ritual completes was deleted by another GM.']);
    expect(tracker.hasUnsavedValues()).toBe(false);
  });

  describe('what would be lost', () => {
    it('names values that failed to save, not deletes that failed', () => {
      load(countdown(), countdown({ id: 2, name: 'Fog' }), countdown({ id: 3, name: 'Ferry' }));
      expect(tracker.failedText()).toBe('');

      tracker.setValue(1, 7);
      fail(valueOf(1));
      tracker.setValue(2, 7);
      fail(valueOf(2));
      tracker.remove(3);
      fail(httpMock.expectOne(`${BASE_URL}/3`));

      expect(tracker.failedText()).toBe('Countdown: The ritual completes; Countdown: Fog');
    });

    it('counts a value as unsaved from the click until the server has it', () => {
      load(countdown());
      expect(tracker.hasUnsavedValues()).toBe(false);

      tracker.setValue(1, 7);
      expect(tracker.hasUnsavedValues()).toBe(true);

      valueOf(1).flush(countdown({ currentValue: 7 }));
      expect(tracker.hasUnsavedValues()).toBe(false);
    });
  });

  describe('coming back to the page', () => {
    function comeBack(): void {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
    }

    it('shows what other GMs changed', () => {
      load(countdown());
      comeBack();
      load(countdown({ currentValue: 2 }), countdown({ id: 2, currentValue: 4 }));

      expect(values()).toEqual([2, 4]);
    });

    it('keeps a value that is not saved', () => {
      load(countdown(), countdown({ id: 2 }));
      tracker.setValue(1, 7);
      fail(valueOf(1));
      comeBack();
      load(countdown({ currentValue: 3 }), countdown({ id: 2, currentValue: 3 }));

      expect(values()).toEqual([7, 3]);
    });

    it('keeps a value that was saved while the list was on its way', () => {
      load(countdown());
      comeBack();
      const slow = list();
      tracker.setValue(1, 7);
      valueOf(1).flush(countdown({ currentValue: 7 }));
      slow.flush([countdown()]);

      expect(values()).toEqual([7]);
    });

    it('keeps the list when it cannot be loaded', () => {
      load(countdown());
      comeBack();
      fail(list());

      expect(values()).toEqual([8]);
      expect(tracker.loadFailed()).toBe(true);
    });
  });

  describe('adding and deleting', () => {
    const request = { campaignId: 7, name: 'Guards', type: 'STANDARD', loopBehavior: 'NONE', startingValue: 4 } as const;

    it('does not add a countdown under another login', () => {
      load();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (TestBed.inject(AuthService) as any)['currentUser'].set({ id: 2 });

      tracker.add(request).subscribe({ error: () => undefined });

      httpMock.expectNone(BASE_URL);
    });

    it('keeps a new countdown that a list on its way does not know', () => {
      load(countdown());
      tracker.reload();
      const slow = list();
      tracker.add(request).subscribe();
      httpMock.expectOne(BASE_URL).flush(countdown({ id: 9 }));
      slow.flush([countdown()]);

      expect(tracker.countdowns().map(({ id }) => id)).toEqual([1, 9]);
    });

    it('does not bring back a deleted countdown with a list that was on its way', () => {
      load(countdown(), countdown({ id: 2 }));
      tracker.reload();
      const slow = list();
      tracker.remove(1);
      httpMock.expectOne(`${BASE_URL}/1`).flush(null);
      slow.flush([countdown(), countdown({ id: 2 })]);

      expect(tracker.countdowns().map(({ id }) => id)).toEqual([2]);
    });

    it('puts a countdown back in its place when deleting it fails, without undoing other changes', () => {
      load(countdown(), countdown({ id: 2, displayOrder: 1 }));
      tracker.remove(1);
      tracker.setValue(2, 5);
      valueOf(2).flush(countdown({ id: 2, displayOrder: 1, currentValue: 5 }));
      fail(httpMock.expectOne(`${BASE_URL}/1`));

      expect(values()).toEqual([8, 5]);
      expect(tracker.failures().get(1)).toBe('delete');

      tracker.retry(1);
      httpMock.expectOne(`${BASE_URL}/1`).flush(null);
      expect(values()).toEqual([5]);
    });

    it('is content when the countdown was already gone', () => {
      load(countdown());
      tracker.remove(1);
      fail(httpMock.expectOne(`${BASE_URL}/1`), 404);

      expect(values()).toEqual([]);
    });
  });

  describe('for a GM who signs out or leaves', () => {
    const changes = () => TestBed.inject(UnsavedChanges);

    beforeEach(() => load(countdown()));

    it('names a value while it is being saved and after it failed', () => {
      tracker.setValue(1, 5);
      expect(changes().isSaving()).toBe(true);
      expect(changes().text()).toBe('Countdown: The ritual completes');

      fail(valueOf(1));
      expect(changes().isSaving()).toBe(false);
      expect(changes().text()).toBe('Countdown: The ritual completes');
    });

    it('is also saving while a countdown is added or deleted', () => {
      tracker.remove(1);
      expect(tracker.isSaving()).toBe(true);
      httpMock.expectOne(`${BASE_URL}/1`).flush(null);
      expect(tracker.isSaving()).toBe(false);

      tracker.add({ campaignId: 7 } as CreateCountdownRequest).subscribe();
      expect(tracker.isSaving()).toBe(true);
      httpMock.expectOne(BASE_URL).flush(countdown({ id: 2 }));
      expect(tracker.isSaving()).toBe(false);
    });

    it('gives up values that failed, but not one on its way', () => {
      tracker.setValue(1, 5);
      tracker.giveUpFailedValues();
      expect(tracker.unsavedText()).toBe('Countdown: The ritual completes');

      fail(valueOf(1));
      tracker.giveUpFailedValues();
      expect(tracker.failedText()).toBe('');
      expect(tracker.unsavedText()).toBe('');
    });
  });
});
