import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CampaignResponse } from '../../../../../shared/models/campaign-api.model';
import { CountdownResponse } from '../../../../../shared/models/countdown-api.model';
import { CampaignCountdowns } from '../../campaign-countdowns.service';
import { GmScreenContext } from '../../gm-screen-context.service';
import { CountdownsPanel } from './countdowns-panel';

const LIST_URL = 'http://localhost:8080/api/dh/countdowns?campaignId=7';
const BASE_URL = 'http://localhost:8080/api/dh/countdowns';

function campaign(): CampaignResponse {
  return {
    id: 7,
    name: 'The Hollow Road',
    creatorId: 1,
    gameMasterIds: [1],
    playerIds: [],
    pendingCharacterSheetIds: [],
    playerCharacterIds: [],
    nonPlayerCharacterIds: [],
    fear: 0,
    isEnded: false,
    createdAt: '',
    lastModifiedAt: '',
  } as CampaignResponse;
}

function countdown(overrides: Partial<CountdownResponse> = {}): CountdownResponse {
  return {
    id: 1,
    campaignId: 7,
    name: 'The ritual completes',
    type: 'CONSEQUENCE',
    loopBehavior: 'NONE',
    startingValue: 8,
    currentValue: 8,
    displayOrder: 0,
    createdAt: '',
    lastModifiedAt: '',
    ...overrides,
  };
}

describe('CountdownsPanel', () => {
  let fixture: ComponentFixture<CountdownsPanel>;
  let component: CountdownsPanel;
  let context: GmScreenContext;
  let httpMock: HttpTestingController;

  function setUp(seedCampaign = true): void {
    TestBed.configureTestingModule({
      imports: [CountdownsPanel],
      providers: [provideHttpClient(), provideHttpClientTesting(), GmScreenContext, CampaignCountdowns],
    });
    context = TestBed.inject(GmScreenContext);
    if (seedCampaign) context.setCampaign(campaign());
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CountdownsPanel);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => httpMock.verify());

  it('loads the campaign countdowns on init', () => {
    setUp();
    const request = httpMock.expectOne(LIST_URL);
    expect(request.request.method).toBe('GET');
    request.flush([countdown()]);
  });

  it('issues no request when the campaign id is not yet known', () => {
    setUp(false);
    httpMock.expectNone(LIST_URL);
  });

  it('renders a row per countdown', () => {
    setUp();
    httpMock.expectOne(LIST_URL).flush([countdown(), countdown({ id: 2, name: 'Reinforcements' })]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('app-countdown-row').length).toBe(2);
  });

  it('shows an empty state when there are no countdowns', () => {
    setUp();
    httpMock.expectOne(LIST_URL).flush([]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.gm-panel__note').textContent).toContain(
      'No countdowns yet',
    );
  });

  it('reports a failed load', () => {
    setUp();
    httpMock.expectOne(LIST_URL).flush('boom', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-save-problem').textContent).toContain("Couldn't load the countdowns.");

    fixture.nativeElement.querySelector('app-save-problem button').click();
    httpMock.expectOne(LIST_URL).flush([countdown()]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-save-problem')).toBeNull();
  });

  it('shows a tick that could not be saved, and saves it on another try', () => {
    setUp();
    httpMock.expectOne(LIST_URL).flush([countdown()]);
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.cd-row__controls .gm-panel__btn').click();
    httpMock.expectOne(`${BASE_URL}/1/value`).flush('boom', { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cd-row__value').textContent).toBe('7');
    fixture.nativeElement.querySelector('app-save-problem button').click();

    const request = httpMock.expectOne(`${BASE_URL}/1/value`);
    expect(request.request.body).toEqual({ currentValue: 7 });
    request.flush(countdown({ currentValue: 7 }));
  });

  it('POSTs and appends a newly created countdown', () => {
    setUp();
    httpMock.expectOne(LIST_URL).flush([]);

    component.form.setValue({
      name: 'Reinforcements',
      type: 'STANDARD',
      loopBehavior: 'NONE',
      startingValue: 4,
    });
    component.onSubmit();

    const request = httpMock.expectOne(BASE_URL);
    expect(request.request.body.campaignId).toBe(7);
    request.flush(countdown({ id: 9, name: 'Reinforcements' }));

    expect(component.countdowns()).toHaveLength(1);
  });

  it('does not submit an invalid form', () => {
    setUp();
    httpMock.expectOne(LIST_URL).flush([]);

    component.form.setValue({ name: '', type: 'STANDARD', loopBehavior: 'NONE', startingValue: 4 });
    component.onSubmit();

    httpMock.expectNone(BASE_URL);
  });

  it('keeps the form and says so when creation fails', () => {
    setUp();
    httpMock.expectOne(LIST_URL).flush([]);
    component.toggleAddForm();
    component.form.setValue({
      name: 'Reinforcements',
      type: 'STANDARD',
      loopBehavior: 'NONE',
      startingValue: 4,
    });
    component.onSubmit();
    httpMock.expectOne(BASE_URL).flush('boom', { status: 500, statusText: 'Error' });
    httpMock.expectOne(LIST_URL).flush([]);
    fixture.detectChanges();

    expect(component.adding()).toBe(false);
    expect(component.form.controls.name.value).toBe('Reinforcements');
    expect(fixture.nativeElement.querySelector('.form-error').textContent).toContain('Not added.');
  });

  it('renders the rules reference alongside the list', () => {
    setUp();
    httpMock.expectOne(LIST_URL).flush([]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-countdown-help')).not.toBeNull();
  });
});
