import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { CampaignResponse } from '../../../../shared/models/campaign-api.model';
import { EncounterResponse } from '../../../../shared/models/encounter-api.model';
import { EncounterRunResponse } from '../../../../shared/models/encounter-run-api.model';
import { EncounterRunService } from '../../../../shared/services/encounter-run.service';
import { EncounterService } from '../../../../shared/services/encounter.service';
import { FightLauncher } from '../../../encounters/fight-launcher.service';
import { CampaignEncounters } from './campaign-encounters';

const ambush = {
  id: 3, name: 'Ambush', campaignId: 7, partySize: 4, tier: 2, spentBattlePoints: 9, suggestedBattlePoints: 14,
  adversaries: [{ id: 1, adversaryId: 5 }],
} as EncounterResponse;

describe('CampaignEncounters', () => {
  let fixture: ComponentFixture<CampaignEncounters>;
  const page = (): HTMLElement => fixture.nativeElement;
  const text = () => page().textContent!.replace(/\s+/g, ' ').trim();
  const button = () => page().querySelector<HTMLButtonElement>('.encounters__start');

  async function show(
    { encounters = [ambush], runs = [] as Partial<EncounterRunResponse>[], isEnded = false, fails = false } = {},
  ) {
    TestBed.configureTestingModule({
      imports: [CampaignEncounters],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: { user: () => ({ id: 1 }) } },
      ],
    });
    const load = vi.spyOn(TestBed.inject(EncounterService), 'getOwnEncounters')
      .mockReturnValue(fails ? throwError(() => new Error('down')) : of(encounters));
    const getRuns = vi.spyOn(TestBed.inject(EncounterRunService), 'getRuns').mockReturnValue(of(runs.map(run => ({ adversaries: [], ...run })) as EncounterRunResponse[]));
    const start = vi.spyOn(TestBed.inject(FightLauncher), 'start').mockReturnValue(new Subject<EncounterRunResponse>());
    const open = vi.spyOn(TestBed.inject(FightLauncher), 'open').mockImplementation(() => undefined);
    fixture = TestBed.createComponent(CampaignEncounters);
    fixture.componentRef.setInput('campaign', { id: 7, isEnded } as CampaignResponse);
    await fixture.whenStable();
    fixture.detectChanges();
    return { load, start, open, getRuns };
  }

  it("lists the GM's encounters of this campaign: the name opens one, the button starts a fight", async () => {
    const { load, start } = await show();

    expect(load).toHaveBeenCalledWith(1, 7);
    expect(page().querySelector('.encounters__name')!.getAttribute('href')).toBe('/encounters/3/edit');
    expect(text()).toContain('Tier 2 · 9/14 pts');

    button()!.click();
    button()!.click();

    expect(start.mock.calls).toEqual([[3, 7, undefined]]);
  });

  it('opens the fight that is in progress, and starts nothing', async () => {
    const { start, open } = await show({ runs: [{ id: 42, encounterId: 3, campaignId: 7, status: 'ACTIVE' }] });
    expect(button()!.textContent!.trim()).toBe('Open fight');

    button()!.click();

    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 42 }));
    expect(start).not.toHaveBeenCalled();
  });

  it('looks for the fight as soon as a start fails', async () => {
    const { start, getRuns } = await show();
    const answer$ = new Subject<EncounterRunResponse>();
    start.mockReturnValue(answer$);
    button()!.click();
    getRuns.mockReturnValue(of([{ id: 42, encounterId: 3, campaignId: 7, status: 'ACTIVE', adversaries: [] } as unknown as EncounterRunResponse]));

    answer$.error(new HttpErrorResponse({ status: 0 }));
    fixture.detectChanges();

    expect(button()!.textContent!.trim()).toBe('Open fight');
  });

  it('says that a start failed only while no fight of it can be found', async () => {
    const { start, getRuns } = await show();
    const answer$ = new Subject<EncounterRunResponse>();
    start.mockReturnValue(answer$);
    const problem = () => fixture.nativeElement.querySelector('.encounters__problem')?.textContent ?? '';

    button()!.click();
    answer$.error(new HttpErrorResponse({ status: 0 }));
    fixture.detectChanges();
    expect(problem()).toContain("Couldn't start");

    getRuns.mockReturnValue(of([{ id: 42, encounterId: 3, campaignId: 7, status: 'ACTIVE', adversaries: [] } as unknown as EncounterRunResponse]));
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();

    expect([problem(), button()!.textContent!.trim()]).toEqual(['', 'Open fight']);
  });

  it('offers to start an ended fight again', async () => {
    const { start } = await show({ runs: [{ id: 42, encounterId: 3, campaignId: 7, status: 'COMPLETED' }] });
    expect(button()!.textContent!.trim()).toBe('Start again');

    button()!.click();

    expect(start.mock.calls).toEqual([[3, 7, undefined]]);
  });

  it('says how to add an encounter made earlier when the campaign has none', async () => {
    await show({ encounters: [] });

    expect(text()).toContain('To add one you have already, open it from Encounters and choose this campaign.');
  });

  it('starts nothing once the campaign has ended', async () => {
    await show({ isEnded: true });

    expect(button()).toBeNull();
    expect(page().querySelector('.encounters__name')).not.toBeNull();
  });

  it('says when the encounters could not be loaded', async () => {
    await show({ fails: true });

    expect(page().querySelector('[role="alert"]')!.textContent).toContain("Couldn't load your encounters.");
  });
});
