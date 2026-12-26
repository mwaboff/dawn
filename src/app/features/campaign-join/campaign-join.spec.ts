import { Location } from '@angular/common';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, convertToParamMap } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { SignInReturn } from '../../core/services/sign-in-return.service';
import { CampaignJoin } from './campaign-join';

describe('CampaignJoin', () => {
  let component: CampaignJoin;
  let fixture: ComponentFixture<CampaignJoin>;
  let httpMock: HttpTestingController;

  function setup(token = 'test-token', state: object = {}): void {
    TestBed.configureTestingModule({
      imports: [CampaignJoin],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ token }),
            },
          },
        },
      ],
    });

    TestBed.inject(Location).replaceState('/campaigns/join/' + token, '', state);
    fixture = TestBed.createComponent(CampaignJoin);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
  }

  afterEach(() => {
    httpMock?.verify();
  });

  it('should show joining state on init', () => {
    setup();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Joining campaign...');
    expect(component.joining()).toBe(true);

    httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/test-token')).flush({});
  });

  it('should call joinCampaign with token from route', () => {
    setup('abc-123');
    fixture.detectChanges();

    const req = httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/abc-123'));
    expect(req.request.method).toBe('POST');
    req.flush({});
  });

  it('should show success state with campaign name', () => {
    setup();
    fixture.detectChanges();

    const req = httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/test-token'));
    req.flush({ campaignId: 1, campaignName: 'Dragon Slayers', message: 'Joined' });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Dragon Slayers');
    expect(component.joining()).toBe(false);
    expect(component.result()).toBeTruthy();
  });

  it('should show View Campaign link on success', () => {
    setup();
    fixture.detectChanges();

    const req = httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/test-token'));
    req.flush({ campaignId: 42, campaignName: 'Test Campaign', message: 'Joined' });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const link = compiled.querySelector('.join-btn');
    expect(link).toBeTruthy();
    expect(link?.textContent?.trim()).toBe('View Campaign');
  });

  it('should show expired error for 400 responses', () => {
    setup();
    fixture.detectChanges();

    const req = httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/test-token'));
    req.flush({ message: 'Expired' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Invite Expired');
    expect(component.error()).toBe('expired');
  });

  it('joins once, also when the page is loaded again or Back leads to it', () => {
    const joined = { campaignId: 1, campaignName: 'Dragon Slayers', message: '' };
    setup();
    fixture.detectChanges();
    httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/test-token')).flush(joined);

    const again = TestBed.createComponent(CampaignJoin);
    again.detectChanges();
    httpMock.expectNone(() => true);
    expect((again.nativeElement as HTMLElement).textContent).toContain('You have joined Dragon Slayers');
  });

  it('does not tell another user that they have joined', () => {
    setup('test-token', { joined: { userId: 7, campaign: { campaignId: 1, campaignName: 'Dragon Slayers', message: '' } } });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Dragon Slayers');
    httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/test-token')).flush({});
  });

  it('hands a visitor without a session over to the sign-in prompt', () => {
    setup();
    const onSessionEnded = vi.spyOn(TestBed.inject(SignInReturn), 'onSessionEnded');
    fixture.detectChanges();

    const req = httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/test-token'));
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(onSessionEnded).toHaveBeenCalled();
    expect(component.error()).toBeNull();
  });

  it('should show invalid error for 404 responses', () => {
    setup();
    fixture.detectChanges();

    const req = httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/test-token'));
    req.flush({ message: 'Not found' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Invalid Invite');
    expect(component.error()).toBe('not-found');
  });

  it('should show generic error for other failures', () => {
    setup();
    fixture.detectChanges();

    const req = httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/test-token'));
    req.flush({ message: 'Server error' }, { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Something Went Wrong');
    expect(component.error()).toBe('unknown');
  });

  it('should show Go to Campaigns link on error', () => {
    setup();
    fixture.detectChanges();

    const req = httpMock.expectOne(r => r.url.includes('/dh/campaigns/join/test-token'));
    req.flush({ message: 'Error' }, { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const link = compiled.querySelector('.join-btn-secondary');
    expect(link).toBeTruthy();
    expect(link?.textContent?.trim()).toBe('Go to Campaigns');
  });
});
