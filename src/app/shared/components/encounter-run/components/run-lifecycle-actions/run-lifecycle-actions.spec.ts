import { describe, it, expect, afterEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
  const mayRestart = vi.fn(() => Promise.resolve(true));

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

  function setup(run = buildRun(), editHref?: string): void {
    TestBed.configureTestingModule({
      imports: [RunLifecycleActions],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    const fight = TestBed.inject(Fights).get(5);
    fight.load();
    http.expectOne(`${runsUrl}/5`).flush(run);

    fixture = TestBed.createComponent(RunLifecycleActions);
    fixture.componentRef.setInput('fight', fight);
    fixture.componentRef.setInput('mayEnd', () => true);
    fixture.componentRef.setInput('mayRestart', mayRestart);
    fixture.componentRef.setInput('encounterLabel', 'Pirate Ambush');
    fixture.componentRef.setInput('editHref', editHref);
    fixture.detectChanges();
  }

  afterEach(() => {
    http.verify();
    mayRestart.mockReset().mockResolvedValue(true);
  });

  it('ends the fight without a question, says so, and offers to reopen it', () => {
    setup();

    press('End fight');
    expect(button('Ending…').disabled).toBe(true);
    answer(`${runsUrl}/5/complete`, ENDED);

    expect(text()).toContain('This fight has ended. Its marks are kept.');
    expect(fixture.componentInstance.announcement()).toBe('Fight ended.');
    expect(button('Restart')).toBeUndefined();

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
    { name: 'restart', run: buildRun(), label: 'Restart', url: `${runsUrl}/5/reset`, message: "Couldn't restart the fight." },
  ])('says that it could not $name the fight, and lets the GM try again', async ({ run, label, url, message }) => {
    setup(run);

    press(label);
    await Promise.resolve();
    refuse(url, 500);
    answer(`${runsUrl}/5`, run);

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toBe(message);
    expect(button(label).disabled).toBe(false);
  });

  it.each([
    { label: 'End fight', url: `${runsUrl}/5/complete`, reason: 'because its campaign has ended' },
    { label: 'Restart', url: `${runsUrl}/5/reset`, reason: 'Its encounter was deleted, or its campaign has ended' },
  ])('says why the server refuses "$label"', async ({ label, url, reason }) => {
    setup();
    press(label);
    await Promise.resolve();
    refuse(url);
    answer(`${runsUrl}/5`, buildRun());

    expect(text()).toContain(reason);
  });

  it('says that nobody knows whether it worked while the server cannot be reached', () => {
    setup();
    press('End fight');
    http.expectOne(`${runsUrl}/5/complete`).error(new ProgressEvent('error'));
    http.expectOne(`${runsUrl}/5`).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(text()).toContain("it isn't known whether the fight ended");
    expect(text()).not.toContain("Couldn't end the fight");

    press('Try again');
    answer(`${runsUrl}/5`, ENDED);
    expect(text()).not.toContain("isn't known");
    expect(button('Reopen')).toBeTruthy();
  });

  it('restarts only when the GM agrees', async () => {
    setup();
    mayRestart.mockResolvedValue(false);
    press('Restart');
    await fixture.whenStable();
    http.expectNone(`${runsUrl}/5/reset`);

    mayRestart.mockResolvedValue(true);
    press('Restart');
    await fixture.whenStable();
    answer(`${runsUrl}/5/reset`, buildRun());
    expect(fixture.componentInstance.announcement()).toBe('Fight restarted.');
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

  describe('Edit', () => {
    const link = (): HTMLAnchorElement | null => fixture.nativeElement.querySelector('a');

    it('is missing without an address', () => {
      setup();
      expect(link()).toBeNull();
    });

    it('opens the encounter in a new tab, and says when the edits come in', () => {
      setup(buildRun(), '/encounters/3/edit');
      expect(link()!.getAttribute('href')).toBe('/encounters/3/edit');
      expect(link()!.target).toBe('_blank');
      expect(link()!.getAttribute('aria-label')).toBe('Edit Pirate Ambush (opens in a new tab)');

      link()!.addEventListener('click', event => event.preventDefault());
      link()!.click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('Restart it to bring your edits in');

      link()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
    });
  });
});
