import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { appConfig } from '../../app.config';
import { CampaignService } from '../../shared/services/campaign.service';
import { UnsavedChanges } from '../../shared/services/unsaved-changes.service';
import { areQueuesWaiting } from '../../shared/utils/save-queue';

describe('watchChanges, as the app uses it', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] }));

  afterEach(() => areQueuesWaiting.next(false));

  it('sees a change, but no load', () => {
    TestBed.inject(HttpClient).get('/list').subscribe();
    expect(TestBed.inject(UnsavedChanges).isSaving()).toBe(false);

    TestBed.inject(HttpClient).post('/item', {}).subscribe();
    expect(TestBed.inject(UnsavedChanges).isSaving()).toBe(true);
  });

  it('leaves GM notes to their own service, because the device keeps them', () => {
    TestBed.inject(CampaignService).updateGmNotes(1, 'angry', 0).subscribe();
    expect(TestBed.inject(UnsavedChanges).text()).toBe('');
  });

  it('also sees a change that sameUserInterceptor holds back, so it has to come first', () => {
    areQueuesWaiting.next(true);
    TestBed.inject(HttpClient).post('/item', {}).subscribe();

    TestBed.inject(HttpTestingController).expectNone('/item');
    expect(TestBed.inject(UnsavedChanges).isSaving()).toBe(true);
  });
});
