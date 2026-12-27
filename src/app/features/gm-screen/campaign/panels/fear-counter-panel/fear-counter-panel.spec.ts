import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { CampaignResponse } from '../../../../../shared/models/campaign-api.model';
import { FearSharing } from '../../../../../shared/components/journal/table/fear-sharing';
import { GmScreenContext } from '../../gm-screen-context.service';
import { FearCounterPanel } from './fear-counter-panel';

const FEAR_URL = 'http://localhost:8080/api/dh/campaigns/7/fear';

function campaign(fear: number): CampaignResponse {
  return {
    id: 7,
    name: 'The Hollow Road',
    creatorId: 1,
    gameMasterIds: [1],
    playerIds: [],
    pendingCharacterSheetIds: [],
    playerCharacterIds: [],
    nonPlayerCharacterIds: [],
    fear,
    isEnded: false,
    createdAt: '',
    lastModifiedAt: '',
  };
}

describe('FearCounterPanel', () => {
  let fixture: ComponentFixture<FearCounterPanel>;
  let component: FearCounterPanel;
  let context: GmScreenContext;
  let httpMock: HttpTestingController;

  const isShared = signal(false);
  const isNotKnown = signal(false);

  function setUp(fear: number): void {
    TestBed.configureTestingModule({
      imports: [FearCounterPanel],
      providers: [provideHttpClient(), provideHttpClientTesting(), GmScreenContext, { provide: FearSharing, useValue: { isShared, isNotKnown } }],
    });
    context = TestBed.inject(GmScreenContext);
    context.setCampaign(campaign(fear));
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FearCounterPanel);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    isShared.set(false);
    isNotKnown.set(false);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('says so while the players see it, or while nobody knows', () => {
    setUp(3);
    const readout = fixture.nativeElement.querySelector('.fear__readout') as HTMLElement;
    const mark = () => readout.querySelector('app-journal-audience-mark')?.getAttribute('data-kind');
    expect(mark()).toBeUndefined();

    isShared.set(true);
    fixture.detectChanges();
    expect(mark()).toBe('ALL');
    expect(readout.textContent).toContain('Players see Fear');

    isNotKnown.set(true);
    fixture.detectChanges();
    expect(mark()).toBe('notKnown');
    expect(readout.textContent).toContain('It isn’t known whether players see Fear');
  });

  it('renders the current fear value', () => {
    setUp(3);

    expect(fixture.nativeElement.querySelector('.fear__value').textContent.trim()).toBe('3');
  });

  it('PATCHes the new value when fear is increased', () => {
    setUp(3);

    component.adjust(1);

    const request = httpMock.expectOne(FEAR_URL);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ fear: 4 });
    request.flush(campaign(4));
  });

  it('updates optimistically before the request resolves', () => {
    setUp(3);

    component.adjust(1);

    expect(component.fear()).toBe(4);
    httpMock.expectOne(FEAR_URL).flush(campaign(4));
  });

  describe('when the save fails', () => {
    const buttons = () => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('app-save-problem button'));

    beforeEach(() => {
      setUp(3);
      component.adjust(1);
      httpMock.expectOne(FEAR_URL).flush('boom', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
    });

    it('keeps the value and says so', () => {
      expect(component.fear()).toBe(4);
      expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toBe('Fear not saved.');
    });

    it('sends the value again on "Try again"', () => {
      buttons()[0].click();
      fixture.detectChanges();

      expect(buttons()).toEqual([]);
      const request = httpMock.expectOne(FEAR_URL);
      expect(request.request.body).toEqual({ fear: 4 });
      request.flush(campaign(4));
    });

    it('goes back to the saved value', () => {
      buttons()[1].click();
      fixture.detectChanges();

      expect(component.fear()).toBe(3);
      expect(buttons()).toEqual([]);
      httpMock.expectOne('http://localhost:8080/api/dh/campaigns/7').flush(campaign(3));
    });
  });

  it('clamps at 12 and issues no request', () => {
    setUp(12);

    component.adjust(1);

    expect(component.fear()).toBe(12);
    httpMock.expectNone(FEAR_URL);
  });

  it('clamps at 0 and issues no request', () => {
    setUp(0);

    component.adjust(-1);

    expect(component.fear()).toBe(0);
    httpMock.expectNone(FEAR_URL);
  });

  it.each([{ fear: 0, off: 0 }, { fear: 12, off: 1 }])('turns off only the step that is not possible at $fear', ({ fear, off }) => {
    setUp(fear);

    const steps = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.fear__step'));
    expect(steps.map(step => step.getAttribute('aria-disabled'))).toEqual(off === 0 ? ['true', 'false'] : ['false', 'true']);
  });

  describe('the tokens', () => {
    const tokens = () => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.resource-box'));
    const filled = () => tokens().filter(token => token.classList.contains('resource-box--marked')).length;

    it('show the Fear out of twelve', () => {
      setUp(5);

      expect(tokens()).toHaveLength(12);
      expect(filled()).toBe(5);
    });

    it('set it with one click', () => {
      setUp(5);
      tokens()[8].click();

      expect(component.fear()).toBe(9);
      expect(httpMock.expectOne(FEAR_URL).request.body).toEqual({ fear: 9 });
    });

    it('take the last one off when it is clicked', () => {
      setUp(5);
      tokens()[4].click();

      expect(httpMock.expectOne(FEAR_URL).request.body).toEqual({ fear: 4 });
    });

    it('count together with the steps before the first answer', () => {
      setUp(5);
      tokens()[7].click();
      component.adjust(1);
      component.adjust(1);

      expect(component.fear()).toBe(10);
      httpMock.expectOne(FEAR_URL).flush(campaign(8));
      expect(httpMock.expectOne(FEAR_URL).request.body).toEqual({ fear: 10 });
    });

    it('follow another GM', () => {
      setUp(5);
      context.patchCampaign(campaign(2));
      fixture.detectChanges();

      expect(filled()).toBe(2);
    });
  });

  it('saves when the increment button is clicked', () => {
    setUp(5);

    const increment: HTMLButtonElement = fixture.nativeElement.querySelectorAll('.fear__step')[1];
    increment.click();

    expect(httpMock.expectOne(FEAR_URL).request.body).toEqual({ fear: 6 });
  });
});
