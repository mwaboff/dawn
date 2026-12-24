import { afterEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';

import { AuthService } from '../../../core/services/auth.service';
import { EncounterRunView } from '../../../shared/components/encounter-run/encounter-run-view';
import { EncounterRunResponse } from '../../../shared/models/encounter-run-api.model';
import { buildRunAdversary } from '../../../shared/testing/build-fight';
import { EncounterRunPage } from './encounter-run-page';

const api = 'http://localhost:8080/api/dh';
const encounterUrl = `${api}/encounters/1`;
const activeRunsUrl = `${api}/encounter-runs?status=ACTIVE`;
const ENCOUNTER = { id: 1, name: 'Ambush at the Ford', creatorId: 1, adversaries: [{}, {}] };

function buildRun(overrides: Partial<EncounterRunResponse> = {}): EncounterRunResponse {
  return {
    id: 42,
    encounterId: 1,
    encounterName: 'Ambush at the Ford',
    startedById: 1,
    status: 'ACTIVE',
    startedAt: '2026-01-01T00:00:00Z',
    adversaries: [],
    createdAt: '2026-01-01T00:00:00Z',
    lastModifiedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('EncounterRunPage', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let page: EncounterRunPage;

  const element = () => harness.routeNativeElement!;
  const button = (label: string) =>
    [...element().querySelectorAll('button')].find(({ textContent }) => textContent.trim() === label);
  const settle = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  const answer = async (url: string, body: unknown) => {
    http.expectOne(url).flush(body as object);
    await settle();
  };
  const refuse = async (url: string, status: number) => {
    http.expectOne(url).flush('no', { status, statusText: 'Refused' });
    await settle();
  };

  async function open(url: string): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'encounters/:id/run', component: EncounterRunPage }], withComponentInputBinding()),
        { provide: AuthService, useValue: { user: signal({ id: 1 }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
    page = await harness.navigateByUrl(url, EncounterRunPage);
  }

  afterEach(() => http.verify());

  describe('without a fight in the address', () => {
    it('starts nothing, and offers a button that does', async () => {
      await open('/encounters/1/run');
      http.expectOne(activeRunsUrl).flush([buildRun({ id: 9, encounterId: 2 })]);
      await answer(encounterUrl, ENCOUNTER);

      expect(element().textContent).toContain('Ambush at the Ford');
      expect(element().textContent).toContain('2 adversaries');

      button('Start fight')!.click();
      const start = http.expectOne(`${encounterUrl}/runs`);
      expect(start.request.body).toEqual({});
      start.flush(buildRun());
      http.expectOne(encounterUrl).flush(ENCOUNTER);
      await settle();

      expect(TestBed.inject(Router).url).toBe('/encounters/1/run?fight=42');
      await answer(`${api}/encounter-runs/42`, buildRun());
      expect(element().querySelector('.switcher__fight')!.textContent).toBe('Ambush at the Ford');
      // Printing the page gives the fight.
      expect(element().querySelector('app-encounter-switcher')!.classList).toContain('print-this');
      expect(document.activeElement).toBe(element().querySelector('.switcher__name'));
    });

    it.each([
      { name: 'links to the editor for an own encounter', creatorId: 1, href: '/encounters/1/edit' },
      { name: "has no Edit link for someone else's encounter", creatorId: 2, href: undefined },
    ])('$name', async ({ creatorId, href }) => {
      await open('/encounters/1/run');
      http.expectOne(activeRunsUrl).flush([]);
      await answer(encounterUrl, { ...ENCOUNTER, creatorId });

      expect(element().querySelector('.run-page-start a')?.getAttribute('href') ?? undefined).toBe(href);
    });

    it('moves on to the fight in progress', async () => {
      await open('/encounters/1/run');
      http.expectOne(activeRunsUrl).flush([buildRun()]);
      await answer(encounterUrl, ENCOUNTER);

      expect(TestBed.inject(Router).url).toBe('/encounters/1/run?fight=42');
      http.expectOne(`${api}/encounter-runs/42`);
    });

    it('says when it could not start the fight, and lets the GM try again', async () => {
      await open('/encounters/1/run');
      http.expectOne(activeRunsUrl).flush([]);
      await answer(encounterUrl, ENCOUNTER);

      button('Start fight')!.click();
      await refuse(`${encounterUrl}/runs`, 500);

      expect(element().querySelector('[role="alert"]')!.textContent).toBe("Couldn't start the fight.");
      expect(button('Start fight')!.disabled).toBe(false);
    });

    it('says so when Start leads to a fight that was in progress already, with marks', async () => {
      const marked = buildRunAdversary({ hitPointsMarked: 2 });
      await open('/encounters/1/run');
      http.expectOne(activeRunsUrl).flush([]);
      await answer(encounterUrl, ENCOUNTER);
      button('Start fight')!.click();
      await answer(`${encounterUrl}/runs`, buildRun({ adversaries: [marked] }));
      await answer(encounterUrl, ENCOUNTER);
      await answer(`${api}/encounter-runs/42`, buildRun({ adversaries: [marked] }));

      expect(element().textContent).toContain('This fight was already in progress');
    });

    it('offers to load again after a failure', async () => {
      await open('/encounters/1/run');
      http.expectOne(activeRunsUrl).flush([]);
      await refuse(encounterUrl, 500);

      button('Try Again')!.click();
      http.expectOne(activeRunsUrl).flush([]);
      await answer(encounterUrl, ENCOUNTER);

      expect(button('Start fight')).toBeTruthy();
    });
  });

  describe('with two fights that are both loaded', () => {
    const running = buildRun({ adversaries: [buildRunAdversary()] });
    const ended = buildRun({ id: 41, status: 'COMPLETED' });

    /** Shows a fight. It was open before, so its last known values are on screen at once. */
    async function show(run: EncounterRunResponse): Promise<void> {
      await harness.navigateByUrl(`/encounters/1/run?fight=${run.id}`);
      await answer(`${api}/encounter-runs/${run.id}`, run);
    }

    async function openBoth(last: EncounterRunResponse): Promise<void> {
      const first = last === running ? ended : running;
      await open(`/encounters/1/run?fight=${first.id}`);
      await answer(`${api}/encounter-runs/${first.id}`, first);
      await show(last);
    }

    it('leaves the message about a refused reopen behind', async () => {
      await openBoth(ended);
      button('Reopen')!.click();
      await refuse(`${api}/encounter-runs/41/reopen`, 400);
      await answer(`${api}/encounter-runs/41`, ended);
      await answer(activeRunsUrl, [running]);

      button('Open that fight')!.click();
      await settle();
      await answer(`${api}/encounter-runs/42`, running);

      expect(button('End fight')).toBeTruthy();
      expect(button('Open that fight')).toBeUndefined();
    });

    it('takes an open question as answered with no', async () => {
      await openBoth(running);
      element().querySelectorAll<HTMLButtonElement>('.resource-box')[1].click();
      await refuse(`${api}/encounter-runs/42/adversaries/1`, 500);
      button('End fight')!.click();
      await settle();
      expect(element().querySelector('app-confirm-dialog')).toBeTruthy();

      await show(ended);

      expect(element().querySelector('app-confirm-dialog')).toBeNull();
      http.expectNone(`${api}/encounter-runs/42/complete`);
    });

    it('does not end a fight when a mark fails after the GM went to the other one', async () => {
      await openBoth(running);
      element().querySelectorAll<HTMLButtonElement>('.resource-box')[1].click();
      const mark = http.expectOne(`${api}/encounter-runs/42/adversaries/1`);
      button('End fight')!.click();
      await show(ended);

      mark.flush('no', { status: 500, statusText: 'Refused' });
      await settle();
      http.expectNone(`${api}/encounter-runs/42/complete`);

      await show(running);
      expect(element().textContent).toContain('Not saved: HP');
      expect(element().querySelectorAll('app-run-roster .resource-box--marked').length).toBe(2);
    });
  });

  describe('with a fight in the address', () => {
    it('opens that fight, also when it has ended, and starts nothing', async () => {
      await open('/encounters/1/run?fight=42');
      await answer(`${api}/encounter-runs/42`, buildRun({ status: 'COMPLETED' }));

      expect(button('Reopen')).toBeTruthy();
    });

    it.each([
      { name: "the campaign's fights for a fight of a campaign", campaignId: 7, url: `${api}/encounter-runs?campaignId=7` },
      { name: "the GM's own fights for one without", campaignId: undefined, url: `${api}/encounter-runs` },
    ])('lists $name, and opens the chosen one', async ({ campaignId, url }) => {
      const other = buildRun({ id: 43, encounterId: 2, encounterName: 'Bridge', campaignId });
      await open('/encounters/1/run?fight=42');
      await answer(`${api}/encounter-runs/42`, buildRun({ campaignId }));
      element().querySelector<HTMLButtonElement>('.switcher__name')!.click();
      await settle();
      http.expectOne(url).flush([other, buildRun({ campaignId })]);
      await answer(`${api}/encounters?page=0&size=100&creatorId=1`, { content: [ENCOUNTER], totalPages: 1 });

      document.querySelector<HTMLButtonElement>('[aria-label="Open Bridge"]')!.click();
      await settle();
      expect(TestBed.inject(Router).url).toBe('/encounters/2/run?fight=43');
      await answer(`${api}/encounter-runs/43`, other);
      expect(document.activeElement).toBe(element().querySelector('.switcher__name'));
    });

    it('takes the focus to the name of the other fight when the GM goes back', async () => {
      await open('/encounters/1/run?fight=42');
      await answer(`${api}/encounter-runs/42`, buildRun());
      await harness.navigateByUrl('/encounters/1/run?fight=43');
      await answer(`${api}/encounter-runs/43`, buildRun({ id: 43, encounterName: 'Bridge' }));

      expect(document.activeElement!.textContent).toContain('Bridge');
    });

    it('moves on to the other fight of the encounter when the GM wants that', async () => {
      await open('/encounters/1/run?fight=42');
      await answer(`${api}/encounter-runs/42`, buildRun({ status: 'COMPLETED' }));

      void page.openFight(buildRun({ id: 43 }));
      await settle();

      expect(TestBed.inject(Router).url).toBe('/encounters/1/run?fight=43');
      await answer(`${api}/encounter-runs/43`, buildRun({ id: 43 }));
      expect(button('End fight')).toBeTruthy();
    });

    it('asks the fight before it is left', async () => {
      await open('/encounters/1/run?fight=42');
      await answer(`${api}/encounter-runs/42`, buildRun());
      const leave = Promise.resolve(false);
      const view = harness.routeDebugElement!.query(By.directive(EncounterRunView)).componentInstance;
      vi.spyOn(view, 'canLeave').mockReturnValue(leave);

      expect(page.canLeave()).toBe(leave);
    });
  });

  it.each(['abc', '-3'])('shows an error and asks the server nothing for the id "%s"', async id => {
    await open(`/encounters/${id}/run`);

    expect(element().querySelector('.run-page-error')).toBeTruthy();
    expect(page.canLeave()).toBe(true);
  });
});
