import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { UnsavedChanges } from '../../../shared/services/unsaved-changes.service';
import { GmScreenContext } from './gm-screen-context.service';

const CAMPAIGN_URL = 'http://localhost:8080/api/dh/campaigns/7';

function campaign(overrides: Partial<CampaignResponse> = {}): CampaignResponse {
  return {
    id: 7,
    name: 'The Hollow Road',
    creatorId: 1,
    gameMasterIds: [1],
    playerIds: [],
    pendingCharacterSheetIds: [],
    playerCharacterIds: [],
    nonPlayerCharacterIds: [],
    fear: 3,
    isEnded: false,
    createdAt: '',
    lastModifiedAt: '',
    ...overrides,
  };
}

describe('GmScreenContext', () => {
  let context: GmScreenContext;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), GmScreenContext],
    });
    context = TestBed.inject(GmScreenContext);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('seeds campaign, id and fear from setCampaign', () => {
    context.setCampaign(campaign());

    expect(context.campaignId()).toBe(7);
    expect(context.fear()).toBe(3);
  });

  function signIn(id: number): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (TestBed.inject(AuthService) as any)['currentUser'].set({ id });
  }

  it('does not send a change that waits under another login', () => {
    signIn(1);
    context.setCampaign(campaign());
    context.setFear(4);
    const first = httpMock.expectOne(request => request.method === 'PATCH');
    context.setFear(5);

    signIn(2);
    first.flush(campaign({ fear: 4 }));

    httpMock.expectNone(request => request.method === 'PATCH');
    expect(context.fearFailed()).toBe(true);
  });

  it('sends nothing when a page saves once more after someone else signed in', () => {
    signIn(1);
    context.setCampaign(campaign());

    signIn(2);
    context.setFear(5);

    httpMock.expectNone(request => request.method === 'PATCH');
  });

  it('shows another GM’s Fear when an answer brings it', () => {
    context.setCampaign(campaign());

    context.patchCampaign(campaign({ fear: 9 }));

    expect(context.fear()).toBe(9);
  });

  it('keeps expanded collections a patch response omits', () => {
    const sheet = {
      id: 42,
      name: 'Rooke',
      level: 3,
      ownerId: 5,
      createdAt: '',
      lastModifiedAt: '',
    };
    context.setCampaign(campaign({ playerCharacters: [sheet], playerCharacterIds: [42] }));

    // What PATCH /campaigns/7/fear actually answers with: no expand, so no roster.
    context.patchCampaign(campaign({ fear: 9 }));

    expect(context.campaign()?.playerCharacters).toEqual([sheet]);
    expect(context.campaign()?.fear).toBe(9);
  });

  it('patches onto nothing when no campaign has been seeded', () => {
    context.patchCampaign(campaign({ fear: 9 }));

    expect(context.campaign()?.fear).toBe(9);
    expect(context.campaignId()).toBe(7);
  });

  describe('saving Fear', () => {
    const fearRequest = () => httpMock.expectOne(`${CAMPAIGN_URL}/fear`);
    const fail = (request: TestRequest) => request.flush('boom', { status: 500, statusText: 'Server Error' });

    beforeEach(() => context.setCampaign(campaign()));

    it('sends the last value once the save before it is answered', () => {
      context.setFear(4);
      const first = fearRequest();
      context.setFear(5);
      context.setFear(6);
      first.flush(campaign({ fear: 4 }));

      expect(context.fear()).toBe(6);
      expect(context.fearSaving()).toBe(true);
      const last = fearRequest();
      expect(last.request.body).toEqual({ fear: 6 });
      last.flush(campaign({ fear: 6 }));
      expect(context.fearSaving()).toBe(false);
      expect(context.isFearUnsaved()).toBe(false);
    });

    it('keeps the value after a failure, also when another answer comes in', () => {
      context.setFear(4);
      fail(fearRequest());
      context.patchCampaign(campaign({ fear: 9 }));

      expect(context.fear()).toBe(4);
      expect(context.fearFailed()).toBe(true);
      expect(context.isFearUnsaved()).toBe(true);
      expect(context.failedText()).toBe('Fear 4');
    });

    it('is no longer failed once a newer value is saved', () => {
      context.setFear(4);
      const first = fearRequest();
      context.setFear(5);
      fail(first);
      fearRequest().flush(campaign({ fear: 5 }));

      expect(context.fearFailed()).toBe(false);
      expect(context.failedText()).toBe('');
      expect(context.fear()).toBe(5);
    });

    it('shows the server’s Fear after the change is dropped', () => {
      context.setFear(4);
      fail(fearRequest());
      context.dropFearChange();
      expect(context.fear()).toBe(3);
      expect(context.fearFailed()).toBe(false);

      httpMock.expectOne(CAMPAIGN_URL).flush(campaign({ fear: 8 }));
      expect(context.fear()).toBe(8);
    });

    it('falls back on the last answer when the campaign cannot be loaded', () => {
      context.setFear(4);
      fail(fearRequest());
      context.dropFearChange();
      fail(httpMock.expectOne(CAMPAIGN_URL));

      expect(context.fear()).toBe(3);
    });
  });

  it('saves no Fear before a campaign is set', () => {
    context.setFear(4);
    context.dropFearChange();

    httpMock.expectNone(() => true);
  });

  describe('for a GM who signs out or leaves', () => {
    const answers = (): TestRequest => httpMock.expectOne(request => request.method === 'PATCH');
    const refuse = (request: TestRequest) => request.flush('no', { status: 500, statusText: 'Refused' });

    beforeEach(() => {
      context.setCampaign(campaign());
      context.setFear(4);
    });

    it('names Fear while it is being saved and after it failed', () => {
      const changes = TestBed.inject(UnsavedChanges);
      expect(changes.isSaving()).toBe(true);
      expect(changes.text()).toBe('Fear 4');

      refuse(answers());
      expect(changes.isSaving()).toBe(false);
      expect(changes.text()).toBe('Fear 4');
    });

    it('does not call Fear failed while a newer change is on its way', () => {
      const first = answers();
      context.setFear(5);
      refuse(first);
      expect(context.fearFailed()).toBe(false);
      expect(context.isSaving()).toBe(true);

      answers().flush(campaign({ fear: 5 }));
      expect(context.isSaving()).toBe(false);
      expect(context.unsavedText()).toBe('');
    });

    it('gives up a change that failed, but not one on its way', () => {
      context.giveUpFailedChange();
      expect(context.unsavedText()).toBe('Fear 4');

      refuse(answers());
      context.giveUpFailedChange();
      expect(context.failedText()).toBe('');
      expect(context.unsavedText()).toBe('');
      expect(context.fear()).toBe(campaign().fear);
    });

    it('takes no Fear once its page was left, because it may be old by then', () => {
      answers().flush(campaign({ fear: 4 }));
      context.ngOnDestroy();

      expect(context.setFear(5).isDropped()).toBe(true);

      httpMock.expectNone(request => request.method === 'PATCH');
    });
  });

  describe('for a GM who comes straight back', () => {
    const sent = () => httpMock.match(request => request.method === 'PATCH');
    const next = (): TestRequest => {
      const requests = sent();
      expect(requests).toHaveLength(1);
      return requests[0];
    };
    const refuse = (request: TestRequest) => request.flush('no', { status: 500, statusText: 'Refused' });

    /** A page of its own, as each visit has. */
    function visit(id = 7) {
      const injector = createEnvironmentInjector([GmScreenContext], TestBed.inject(EnvironmentInjector));
      const page = injector.get(GmScreenContext);
      return { page, load: (fear: number) => page.setCampaign(campaign({ id, fear })), leave: () => injector.destroy() };
    }

    /** Clicks Fear from 2 to 4 and leaves. The first save is on its way, and the last one waits. */
    function clickAndLeave() {
      const { page, load, leave } = visit();
      load(2);
      const changes = [page.setFear(3), page.setFear(4)];
      const first = next();
      leave();
      return { first, changes };
    }

    beforeEach(() => signIn(1));

    it('goes on from the last click, and sends everything in one order', () => {
      const { first } = clickAndLeave();
      const { page, load } = visit();
      load(2);
      expect(page.fear()).toBe(4);
      expect(page.fearSaving()).toBe(true);

      page.setFear(5);
      expect(sent()).toHaveLength(0);
      first.flush(campaign({ fear: 3 }));
      expect(page.fear()).toBe(5);

      const last = next();
      expect(last.request.body).toEqual({ fear: 5 });
      last.flush(campaign({ fear: 5 }));
      expect(page.fear()).toBe(5);
      expect(page.fearSaving()).toBe(false);
    });

    it('keeps the number over a refresh until it is saved, and takes in newer ones after that', () => {
      const { first } = clickAndLeave();
      const { page, load } = visit();
      load(2);
      first.flush(campaign({ fear: 3 }));
      page.patchCampaign(campaign({ fear: 3 }));
      expect(page.fear()).toBe(4);

      next().flush(campaign({ fear: 4 }));
      expect(page.fearSaving()).toBe(false);
      expect(page.isFearUnsaved()).toBe(false);
      page.patchCampaign(campaign({ fear: 9 }));
      expect(page.fear()).toBe(9);
    });

    it('shows what was saved while the page was loading, and not the number from before', () => {
      const { first } = clickAndLeave();
      const { page, load } = visit();
      first.flush(campaign({ fear: 3 }));
      next().flush(campaign({ fear: 4 }));
      load(2);

      expect(page.fear()).toBe(4);
      expect(page.fearSaving()).toBe(false);
    });

    it.each(['while the GM is away', 'after the return'])('says that Fear is not saved if that fails %s, and can try it again', when => {
      const { first } = clickAndLeave();
      const { page, load } = visit();
      if (when === 'after the return') load(2);
      refuse(first);
      refuse(next());
      if (when === 'while the GM is away') load(2);

      expect(page.fear()).toBe(4);
      expect(page.fearFailed()).toBe(true);
      expect(page.fearSaving()).toBe(false);
      expect(page.failedText()).toBe('Fear 4');

      page.setFear(page.fear());
      const again = next();
      expect(again.request.body).toEqual({ fear: 4 });
      again.flush(campaign({ fear: 4 }));
      expect(page.failedText()).toBe('');
    });

    it('goes on with it again after a second visit', () => {
      const { first } = clickAndLeave();
      const second = visit();
      second.load(2);
      second.page.setFear(5);
      second.leave();
      const { page, load } = visit();
      load(2);
      expect(page.fear()).toBe(5);

      first.flush(campaign({ fear: 3 }));
      refuse(next());
      expect(page.fear()).toBe(5);
      expect(page.fearFailed()).toBe(true);
    });

    it('leaves the Fear of another campaign alone, and still knows its own after that', () => {
      const { first } = clickAndLeave();
      const other = visit(8);
      other.load(7);
      expect(other.page.fear()).toBe(7);
      expect(other.page.fearSaving()).toBe(false);
      other.leave();

      const { page, load } = visit();
      load(2);
      expect(page.fear()).toBe(4);
      first.flush(campaign({ fear: 3 }));
      next().flush(campaign({ fear: 4 }));
      expect(other.page.fear()).toBe(7);
    });

    it('hands nothing to another user', () => {
      const { first } = clickAndLeave();
      signIn(2);
      const { page, load } = visit();
      load(2);

      expect(page.fear()).toBe(2);
      first.flush(campaign({ fear: 3 }));
      expect(sent()).toHaveLength(0);
      expect(page.fear()).toBe(2);
      expect(page.fearFailed()).toBe(false);
    });

    it('counts Fear that a fight has paid as paid again, until the GM drops it', () => {
      const { first, changes } = clickAndLeave();
      first.flush(campaign({ fear: 3 }));
      refuse(next());
      expect(changes.map(({ isDropped }) => isDropped())).toEqual([false, true]);

      const { page, load } = visit();
      load(3);
      expect(changes.map(({ isDropped }) => isDropped())).toEqual([false, false]);

      page.dropFearChange();
      expect(changes.map(({ isDropped }) => isDropped())).toEqual([false, true]);
      expect(page.fear()).toBe(3);
      httpMock.expectOne(CAMPAIGN_URL).flush(campaign({ fear: 3 }));
    });

    it('keeps Fear that had failed before the session ended', () => {
      const { page: before, load: open, leave } = visit();
      open(2);
      const change = before.setFear(3);
      refuse(next());
      leave();
      expect(change.isDropped()).toBe(true);

      const { page, load } = visit();
      load(2);

      expect(page.fear()).toBe(3);
      expect(page.fearFailed()).toBe(true);
      expect(change.isDropped()).toBe(false);
    });
  });
});
