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
});
