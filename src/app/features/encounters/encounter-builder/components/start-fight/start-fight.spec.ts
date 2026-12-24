import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject, of, throwError, TimeoutError } from 'rxjs';
import { vi } from 'vitest';

import { AdversaryData } from '../../../../../shared/components/adversary-card/adversary-card.model';
import { EncounterResponse } from '../../../../../shared/models/encounter-api.model';
import { EncounterRunResponse } from '../../../../../shared/models/encounter-run-api.model';
import { EncounterRunService } from '../../../../../shared/services/encounter-run.service';
import { EncounterService } from '../../../../../shared/services/encounter.service';
import { FightLauncher } from '../../../fight-launcher.service';
import { EncounterDraft } from '../../encounter-draft';
import { EncounterSave } from '../../encounter-save';
import { StartFight } from './start-fight';

const guard: AdversaryData = { id: 2, name: 'Bladed Guard', tier: 1, adversaryType: 'STANDARD' };

function response(overrides: Partial<EncounterResponse> = {}): EncounterResponse {
  return {
    id: 7, name: 'Ambush', isOfficial: false, isPublic: false, creatorId: 1, adversaries: [], partySize: 4,
    adjustmentEasier: false, adjustmentTwoPlusSolos: false, adjustmentBonusDamage: false,
    adjustmentLowerTier: false, adjustmentNoElites: false, adjustmentHarder: false,
    suggestedBattlePoints: 14, spentBattlePoints: 0, createdAt: '', lastModifiedAt: '', ...overrides,
  };
}

describe('StartFight', () => {
  let fixture: ComponentFixture<StartFight>;
  let draft: EncounterDraft;
  let saves: EncounterSave;
  const button = (): HTMLButtonElement => fixture.nativeElement.querySelector('.start__button');
  const text = () => fixture.nativeElement.textContent.replace(/\s+/g, ' ').trim();
  const problem = () => fixture.nativeElement.querySelector('[role="alert"]')?.textContent.trim();

  /** `saved` is what the builder has loaded; without it this is a new encounter. */
  async function show({ saved, runs = [] }: { saved?: Partial<EncounterResponse>; runs?: Partial<EncounterRunResponse>[] } = {}) {
    TestBed.configureTestingModule({ imports: [StartFight], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const encounters = TestBed.inject(EncounterService);
    const create = vi.spyOn(encounters, 'createEncounter').mockReturnValue(of(response()));
    const update = vi.spyOn(encounters, 'updateEncounter').mockReturnValue(of(response()));
    // What the server holds, asked for before each save.
    vi.spyOn(encounters, 'getEncounter').mockReturnValue(of(response(saved)));
    const getRuns = vi.spyOn(TestBed.inject(EncounterRunService), 'getRuns').mockReturnValue(of(runs.map(run => ({ adversaries: [], ...run })) as EncounterRunResponse[]));
    const open = vi.spyOn(TestBed.inject(FightLauncher), 'open').mockImplementation(() => undefined);
    const start = vi.spyOn(TestBed.inject(FightLauncher), 'start').mockReturnValue(new Subject<EncounterRunResponse>());

    draft = new EncounterDraft();
    saves = new EncounterSave(draft, encounters);
    if (saved) {
      saves.encounterId.set(7);
      draft.load(response(saved));
    }
    fixture = TestBed.createComponent(StartFight);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('saves', saves);
    await update$();
    return { create, update, start, open, getRuns };
  }
  async function update$() {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  async function press() {
    button().click();
    await update$();
  }

  it('asks for an adversary first', async () => {
    const { create, start } = await show();

    expect([button().disabled, text()]).toEqual([true, 'Add an adversary first']);
    expect(create).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it('saves, then starts one fight, however often it is pressed', async () => {
    const { create, start } = await show();
    draft.add(guard, 1);
    draft.chooseCampaign(3, null);
    await update$();

    await press();
    await press();

    expect(create).toHaveBeenCalledTimes(1);
    expect(start.mock.calls).toEqual([[7, 3, '']]);
    expect(create.mock.invocationCallOrder[0]).toBeLessThan(start.mock.invocationCallOrder[0]);
  });

  it('can be pressed again if the GM stayed in the builder after the start', async () => {
    const { start } = await show();
    start.mockReturnValue(of({ id: 1, encounterId: 7 } as EncounterRunResponse));
    draft.add(guard, 1);
    await update$();

    await press();

    expect(button().getAttribute('aria-disabled')).toBe('false');
  });

  it('starts nothing when the save fails, and says why', async () => {
    const { create, start } = await show();
    create.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    draft.add(guard, 1);
    await update$();

    await press();

    expect(start).not.toHaveBeenCalled();
    expect(problem()).toBe('The fight did not start, because the encounter could not be saved.');
    expect(button().getAttribute('aria-disabled')).toBe('false');
  });

  it('does not save what is saved, so the fight does not count as older than the encounter', async () => {
    const { update, start } = await show({ saved: {} });
    draft.add(guard, 1);
    saves.send();
    update.mockClear();
    await update$();

    await press();

    expect(update).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalled();
  });

  it('waits for a save that is on its way, and saves what was changed meanwhile', async () => {
    const { update, start } = await show({ saved: {} });
    const first = new Subject<EncounterResponse>();
    update.mockReturnValueOnce(first);
    draft.add(guard, 1);
    saves.send();
    draft.add(guard, 1);
    await update$();

    await press();
    expect(start).not.toHaveBeenCalled();

    first.next(response());
    first.complete();
    await update$();

    expect(update).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it.each([
    [403, "You don't run the campaign of Ambush any more, so its fight can't start there. Choose another campaign for it, or none."],
    [400, "Ambush can't be started, because the campaign has ended."],
    [500, "Couldn't start Ambush."],
  ])('says in words why the server did not start it (%d)', async (status, message) => {
    const { start } = await show({ saved: {} });
    start.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
    draft.add(guard, 1);
    await update$();

    await press();

    expect(problem()).toBe(message);
  });

  it.each([
    [[], 'Start fight', ''],
    [[{ encounterId: 7, status: 'ACTIVE' as const }], 'Save and open the fight', 'Changes here reach it only after you restart it.'],
    [[{ encounterId: 7, status: 'COMPLETED' as const }], 'Start again', 'The last one stays as it ended.'],
    [[{ encounterId: 8, status: 'ACTIVE' as const }], 'Start fight', ''],
    [[{ encounterId: 7, campaignId: 9, status: 'ACTIVE' as const }], 'Start fight', ''],
  ])('says what a press leads to: %j', async (runs, label, note) => {
    await show({ saved: {}, runs });
    draft.add(guard, 1);
    await update$();

    expect(button().textContent!.trim()).toBe(label);
    expect(text()).toContain(note);
  });

  const live = { id: 42, encounterId: 7, status: 'ACTIVE' as const, adversaries: [] };

  it('saves, then opens the fight in progress, and starts nothing', async () => {
    const { update, start, open } = await show({ saved: {}, runs: [live] });
    draft.add(guard, 1);
    await update$();

    await press();

    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 42 }));
    expect(update.mock.invocationCallOrder[0]).toBeLessThan(open.mock.invocationCallOrder[0]);
    expect(start).not.toHaveBeenCalled();
  });

  it('saves an encounter without a number of players before it starts its fight', async () => {
    const entry = { id: 1, adversaryId: guard.id, adversary: guard, displayOrder: 0 } as EncounterResponse['adversaries'][number];
    const { update, start } = await show({ saved: { partySize: undefined, adversaries: [entry] } });
    expect(draft.hasUnsavedChanges()).toBe(false);

    await press();

    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.invocationCallOrder[0]).toBeLessThan(start.mock.invocationCallOrder[0]);
  });

  it('knows about the fight it started, also if the GM stayed', async () => {
    const { start, getRuns } = await show({ saved: {} });
    start.mockReturnValue(of(live as unknown as EncounterRunResponse));
    // It knows from the answer, also when it can't load the fights again.
    getRuns.mockReturnValue(throwError(() => new Error('down')));
    draft.add(guard, 1);
    await update$();

    await press();

    expect(button().textContent!.trim()).toBe('Save and open the fight');
  });

  it('looks again after a first start when the fights of the new encounter did not load', async () => {
    const { start, getRuns } = await show();
    const answer$ = new Subject<EncounterRunResponse>();
    start.mockReturnValue(answer$);
    getRuns.mockReturnValue(throwError(() => new Error('down')));
    draft.add(guard, 1);
    await update$();
    await press();
    expect(getRuns).toHaveBeenCalled();
    getRuns.mockReturnValue(of([live as unknown as EncounterRunResponse]));

    answer$.next(live as unknown as EncounterRunResponse);
    answer$.complete();
    await update$();

    expect(button().textContent!.trim()).toBe('Save and open the fight');
  });

  it('does not claim that a new encounter was not saved when the answer is missing', async () => {
    const { create, start } = await show();
    create.mockReturnValue(throwError(() => new TimeoutError()));
    draft.add(guard, 1);
    await update$();

    await press();

    expect(problem()).toBe('The fight did not start, because the save was not confirmed.');
    expect(start).not.toHaveBeenCalled();
  });

  it('looks again when the answer to a start did not come, and finds the fight', async () => {
    const { start, getRuns } = await show({ saved: {} });
    start.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    getRuns.mockReturnValue(of([live as unknown as EncounterRunResponse]));
    draft.add(guard, 1);
    await update$();

    await press();

    expect([button().textContent!.trim(), problem()]).toEqual(['Save and open the fight', undefined]);
  });

  it('says that it did not start while no fight can be found', async () => {
    const { start, getRuns } = await show({ saved: {} });
    start.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    getRuns.mockReturnValue(throwError(() => new Error('down')));
    draft.add(guard, 1);
    await update$();

    await press();

    expect([button().textContent!.trim(), problem()]).toEqual(['Start fight', "Couldn't start Ambush."]);
  });

  it('takes down why it did not start once another campaign is chosen', async () => {
    const { start } = await show({ saved: { campaignId: 3 } });
    start.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    draft.add(guard, 1);
    await update$();
    await press();
    expect(problem()).toContain("You don't run the campaign");

    draft.chooseCampaign(undefined, null);
    await update$();

    expect(problem()).toBeUndefined();
  });

  it.each([
    ['was changed elsewhere', () => of(response({ name: 'Ambush at the ford' })), 'Choose a version at the top before the fight.'],
    ['was deleted', () => throwError(() => new HttpErrorResponse({ status: 404 })), 'There is no fight to start: this encounter was deleted.'],
  ])('starts nothing for an encounter that %s', async (_, answer, message) => {
    const { update, start } = await show({ saved: {} });
    vi.spyOn(TestBed.inject(EncounterService), 'getEncounter').mockReturnValue(answer());
    draft.add(guard, 1);
    saves.check().subscribe();
    await update$();

    await press();

    expect(update).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    expect(problem()).toBe(message);
  });

  it('starts nothing while the choice is open, also with nothing left unsaved', async () => {
    const entry = { id: 1, adversaryId: guard.id, adversary: guard, displayOrder: 0 } as EncounterResponse['adversaries'][number];
    const { start } = await show({ saved: { adversaries: [entry] } });
    vi.spyOn(TestBed.inject(EncounterService), 'getEncounter').mockReturnValue(of(response({ name: 'Ambush at the ford' })));
    draft.changePartySize(1);
    saves.check();
    draft.changePartySize(-1);
    await update$();

    await press();

    expect(start).not.toHaveBeenCalled();
    expect(problem()).toBe('Choose a version at the top before the fight.');
  });

  it('waits for the question to the server before it starts the fight', async () => {
    const { start } = await show({ saved: {} });
    const answer = new Subject<EncounterResponse>();
    vi.spyOn(TestBed.inject(EncounterService), 'getEncounter').mockReturnValue(answer);
    draft.add(guard, 1);
    saves.send();
    saves.check().subscribe();
    await update$();

    await press();
    expect(start).not.toHaveBeenCalled();
    answer.next(response());
    answer.complete();
    await update$();

    expect(start).toHaveBeenCalledTimes(1);
  });
});
