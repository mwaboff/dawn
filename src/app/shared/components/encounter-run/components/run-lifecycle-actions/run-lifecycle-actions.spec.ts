import { describe, it, expect, afterEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';

import { RunLifecycleActions } from './run-lifecycle-actions';
import { Fights } from '../../fights';
import { EncounterRunResponse } from '../../../../models/encounter-run-api.model';

const runsUrl = 'http://localhost:8080/api/dh/encounter-runs';

function buildRun(overrides: Partial<EncounterRunResponse> = {}): EncounterRunResponse {
  return {
    id: 5,
    encounterId: 3,
    startedById: 1,
    status: 'ACTIVE',
    startedAt: '2026-01-01T00:00:00Z',
    adversaries: [],
    createdAt: '2026-01-01T00:00:00Z',
    lastModifiedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

const ENDED = buildRun({ status: 'COMPLETED' });

describe('RunLifecycleActions', () => {
  let fixture: ComponentFixture<RunLifecycleActions>;
  let http: HttpTestingController;

  const text = () => fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  const button = (label: string): HTMLButtonElement =>
    [...fixture.nativeElement.querySelectorAll('button')].find(({ textContent }) => textContent.trim() === label);
  const press = (label: string) => {
    button(label).click();
    fixture.detectChanges();
  };
  const refuse = (url: string, status = 400) => {
    http.expectOne(url).flush('no', { status, statusText: 'Refused' });
    fixture.detectChanges();
  };
  const answer = (url: string, body: unknown) => {
    http.expectOne(url).flush(body as object);
    fixture.detectChanges();
  };

  function setup(run = buildRun()): void {
    TestBed.configureTestingModule({
      imports: [RunLifecycleActions],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fight = TestBed.inject(Fights).get(5);
    fight.load();
    http.expectOne(`${runsUrl}/5`).flush(run);

    fixture = TestBed.createComponent(RunLifecycleActions);
    fixture.componentRef.setInput('fight', fight);
    fixture.componentRef.setInput('mayEnd', () => true);
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  it('ends the fight without a question, says so, and offers to reopen it', () => {
    setup();

    press('End fight');
    expect(button('Ending…').disabled).toBe(true);
    answer(`${runsUrl}/5/complete`, ENDED);

    expect(text()).toContain('This fight has ended. Its marks are kept.');
    expect(fixture.componentInstance.announcement()).toBe('Fight ended.');

    press('Reopen');
    answer(`${runsUrl}/5/reopen`, buildRun());
    expect(button('End fight')).toBeTruthy();
  });

  it('moves the focus to the controls, because the pressed button is gone', async () => {
    setup();
    document.body.append(fixture.nativeElement);
    button('End fight').focus();

    press('End fight');
    answer(`${runsUrl}/5/complete`, ENDED);
    await fixture.whenStable();

    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.run-lifecycle-actions'));
  });

  it.each([
    { name: 'end', run: buildRun(), label: 'End fight', url: `${runsUrl}/5/complete`, message: "Couldn't end the fight." },
    { name: 'reopen', run: ENDED, label: 'Reopen', url: `${runsUrl}/5/reopen`, message: "Couldn't reopen the fight." },
  ])('says that it could not $name the fight, and lets the GM try again', async ({ run, label, url, message }) => {
    setup(run);

    press(label);
    await Promise.resolve();
    refuse(url, 500);
    answer(`${runsUrl}/5`, run);

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toBe(message);
    expect(button(label).disabled).toBe(false);
  });

  it('says why the server refuses to end it', () => {
    setup();
    press('End fight');
    refuse(`${runsUrl}/5/complete`);
    answer(`${runsUrl}/5`, buildRun());

    expect(text()).toContain('because its campaign has ended');
  });

  it('says that nobody knows whether it worked while the server cannot be reached', async () => {
    setup();
    document.body.append(fixture.nativeElement);
    press('End fight');
    http.expectOne(`${runsUrl}/5/complete`).error(new ProgressEvent('error'));
    http.expectOne(`${runsUrl}/5`).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(text()).toContain("it isn't known whether the fight ended");
    expect(text()).not.toContain("Couldn't end the fight");

    button('Try again').focus();
    press('Try again');
    answer(`${runsUrl}/5`, ENDED);
    await fixture.whenStable();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.run-lifecycle-actions'));
    expect(text()).not.toContain("isn't known");
    expect(button('Reopen')).toBeTruthy();
  });

  describe('when the server refuses to reopen', () => {
    function refuseReopen(campaignId?: number): void {
      setup({ ...ENDED, campaignId });
      press('Reopen');
      refuse(`${runsUrl}/5/reopen`);
      answer(`${runsUrl}/5`, { ...ENDED, campaignId });
    }

    it('offers the other fight of that encounter in the same place', () => {
      refuseReopen(7);
      const opened = vi.fn();
      fixture.componentInstance.otherFightOpened.subscribe(opened);
      const other = buildRun({ id: 9, campaignId: 7 });
      answer(`${runsUrl}?status=ACTIVE&campaignId=7`, [buildRun({ id: 8, encounterId: 4, campaignId: 7 }), other]);

      expect(text()).toContain('This encounter already has another fight in progress');
      press('Open that fight');
      expect(opened).toHaveBeenCalledWith(other);
    });

    it('does not offer a fight from a campaign for one without', () => {
      refuseReopen();
      answer(`${runsUrl}?status=ACTIVE`, [buildRun({ id: 8, campaignId: 7 })]);

      expect(button('Open that fight')).toBeUndefined();
      expect(text()).toContain('Its encounter was deleted, or its campaign has ended.');
    });
  });
});
