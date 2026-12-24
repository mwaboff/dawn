import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { By } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { vi } from 'vitest';
import { Subject, of, throwError } from 'rxjs';

import { EncounterBuilder } from './encounter-builder';
import { AuthService } from '../../../core/services/auth.service';
import { EncounterService } from '../../../shared/services/encounter.service';
import { EscapeStack } from '../../../shared/services/escape-stack.service';
import { UnsavedChanges } from '../../../shared/services/unsaved-changes.service';
import { AdversaryService } from '../../../shared/services/adversary.service';
import { EnvironmentService } from '../../../shared/services/environment.service';
import { CampaignService } from '../../../shared/services/campaign.service';
import { EncounterRunService } from '../../../shared/services/encounter-run.service';
import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { EnvironmentResponse } from '../../../shared/models/environment-api.model';
import { AdversaryData } from '../../../shared/components/adversary-card/adversary-card.model';
import { Bestiary } from '../../../shared/components/bestiary/bestiary';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';

const scout: AdversaryData = { id: 5, name: 'Goblin Scout', tier: 1, adversaryType: 'STANDARD' };

function buildEncounterResponse(overrides: Partial<EncounterResponse> = {}): EncounterResponse {
  return {
    id: 1,
    name: 'Goblin Ambush',
    isOfficial: false,
    isPublic: false,
    creatorId: 1,
    adversaries: [],
    partySize: 5,
    adjustmentEasier: false,
    adjustmentTwoPlusSolos: false,
    adjustmentBonusDamage: false,
    adjustmentLowerTier: false,
    adjustmentNoElites: false,
    adjustmentHarder: false,
    suggestedBattlePoints: 17,
    spentBattlePoints: 0,
    createdAt: '2026-01-01T00:00:00',
    lastModifiedAt: '2026-01-01T00:00:00',
    ...overrides,
  };
}

function setup(id: string | null, query: Record<string, string> = {}, campaigns: object[] = []): { fixture: ComponentFixture<EncounterBuilder>; component: EncounterBuilder; encounterService: EncounterService; router: Router } {
  TestBed.configureTestingModule({
    imports: [EncounterBuilder],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}), queryParamMap: convertToParamMap(query) } },
      },
    ],
  });
  vi.spyOn(TestBed.inject(CampaignService), 'getMyCampaigns')
    .mockReturnValue(of({ content: campaigns, totalElements: campaigns.length, totalPages: 1, currentPage: 0, pageSize: 100 }) as never);
  vi.spyOn(TestBed.inject(EncounterRunService), 'getRuns').mockReturnValue(of([]));
  vi.spyOn(TestBed.inject(AdversaryService), 'getAllAdversaries').mockReturnValue(of([]));
  vi.spyOn(TestBed.inject(EnvironmentService), 'getAllEnvironments').mockReturnValue(of([]));
  // A saved encounter is asked for before each save. Without an answer, the save goes out all the same.
  vi.spyOn(TestBed.inject(EncounterService), 'getEncounter').mockReturnValue(throwError(() => new Error('no answer')));
  const fixture = TestBed.createComponent(EncounterBuilder);
  return {
    fixture,
    component: fixture.componentInstance,
    encounterService: TestBed.inject(EncounterService),
    router: TestBed.inject(Router),
  };
}

const statusText = (fixture: ComponentFixture<EncounterBuilder>): string => {
  fixture.detectChanges();
  return fixture.nativeElement.querySelector('.builder__state [role="status"]').textContent.trim();
};

function typeInto(fixture: ComponentFixture<EncounterBuilder>, selector: string, value: string): void {
  const field: HTMLInputElement = fixture.nativeElement.querySelector(selector);
  field.value = value;
  field.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

function pick(fixture: ComponentFixture<EncounterBuilder>, adversary: AdversaryData, count = 1): void {
  fixture.debugElement.query(By.directive(Bestiary)).componentInstance.picked.emit({ adversary, count, points: 2 });
}

/** The budget bar is on screen where the window is narrow enough for the sheet, which the test browser can't say. */
function showBar(fixture: ComponentFixture<EncounterBuilder>, isShown: boolean): void {
  Object.defineProperty(fixture.nativeElement.querySelector('app-budget-bar'), 'offsetParent', { value: isShown ? document.body : null });
}

/** An edit-mode builder that has loaded `overrides`. */
function setupLoaded(overrides: Partial<EncounterResponse> = {}) {
  const context = setup('7');
  vi.spyOn(context.encounterService, 'getEncounter').mockReturnValue(of(buildEncounterResponse({ id: 7, ...overrides })));
  context.fixture.detectChanges();
  return context;
}

describe('EncounterBuilder', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  describe('create mode (no :id)', () => {
    it('does not fetch and starts with an empty roster', () => {
      const { fixture, component, encounterService } = setup(null);
      const spy = vi.spyOn(encounterService, 'getEncounter');

      fixture.detectChanges();

      expect(spy).not.toHaveBeenCalled();
      expect(component.draft.rows()).toEqual([]);
      expect(component.encounterId()).toBeNull();
    });

    it('saves nothing while nobody has touched it', () => {
      const { fixture, component, encounterService } = setup(null);
      fixture.detectChanges();
      const create = vi.spyOn(encounterService, 'createEncounter');

      component.onSave();

      expect(create).not.toHaveBeenCalled();
    });

    it('saves a fight without a name as "New encounter", and shows that name', () => {
      const { fixture, component, encounterService, router } = setup(null);
      fixture.detectChanges();
      vi.spyOn(router, 'navigate').mockResolvedValue(true);
      const create = vi.spyOn(encounterService, 'createEncounter').mockReturnValue(of(buildEncounterResponse({ id: 42 })));

      pick(fixture, scout);
      component.onSave();
      fixture.detectChanges();

      expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'New encounter' }));
      expect(fixture.nativeElement.querySelector('.builder__name-input').value).toBe('New encounter');
    });

    it('creates the encounter and navigates to its edit route on save', () => {
      const { fixture, component, encounterService, router } = setup(null);
      fixture.detectChanges();
      const createSpy = vi
        .spyOn(encounterService, 'createEncounter')
        .mockReturnValue(of(buildEncounterResponse({ id: 42 })));
      const navigateSpy = vi.spyOn(router, 'navigate');

      component.draft.name.set('Goblin Ambush');
      component.onSave();

      expect(createSpy).toHaveBeenCalled();
      expect(navigateSpy).toHaveBeenCalledWith(['/encounters/42/edit'], { replaceUrl: true });
    });

    it('says the save failed when the create request fails', () => {
      const { fixture, component, encounterService } = setup(null);
      fixture.detectChanges();
      vi.spyOn(encounterService, 'createEncounter').mockReturnValue(throwError(() => new Error('boom')));

      component.draft.name.set('Goblin Ambush');
      component.onSave();

      expect(component.saveStatus()).toBe('failed');
      expect(component.saving()).toBe(false);
    });

    it('puts what is picked in the bestiary in the fight, and tells the bestiary', () => {
      const { fixture, component } = setup(null);
      fixture.detectChanges();

      pick(fixture, scout);
      pick(fixture, scout);
      fixture.detectChanges();

      expect(component.draft.rows()[0].copies).toHaveLength(2);
      expect(fixture.debugElement.query(By.directive(Bestiary)).componentInstance.inFight()).toEqual(new Map([[5, 2]]));
    });
  });

  describe('edit mode (:id present)', () => {
    it('loads the encounter and populates state', () => {
      const { fixture, component, encounterService } = setup('7');
      vi.spyOn(encounterService, 'getEncounter').mockReturnValue(of(buildEncounterResponse({ id: 7, name: 'Loaded Fight', partySize: 5 })));

      fixture.detectChanges();

      expect(component.draft.name()).toBe('Loaded Fight');
      expect(component.draft.partySize()).toBe(5);
      expect(component.loading()).toBe(false);
    });

    it('sets loadError when the fetch fails', () => {
      const { fixture, component, encounterService } = setup('7');
      vi.spyOn(encounterService, 'getEncounter').mockReturnValue(throwError(() => new Error('boom')));

      fixture.detectChanges();

      expect(component.loadError()).toBe(true);
    });

    it('can load again after a failure', () => {
      const { fixture, component, encounterService } = setup('7');
      vi.spyOn(encounterService, 'getEncounter')
        .mockReturnValueOnce(throwError(() => new Error('boom')))
        .mockReturnValueOnce(of(buildEncounterResponse({ id: 7 })));
      fixture.detectChanges();

      fixture.nativeElement.querySelector('app-save-problem button').click();
      fixture.detectChanges();

      expect(component.loadError()).toBe(false);
      expect(component.draft.name()).toBe('Goblin Ambush');
    });

    it('updates in place and shows a saved confirmation instead of navigating', () => {
      const { fixture, component, encounterService, router } = setup('7');
      vi.spyOn(encounterService, 'getEncounter').mockReturnValue(of(buildEncounterResponse({ id: 7 })));
      fixture.detectChanges();
      const updateSpy = vi.spyOn(encounterService, 'updateEncounter').mockReturnValue(of(buildEncounterResponse({ id: 7 })));
      const navigateSpy = vi.spyOn(router, 'navigate');

      component.onSave();

      expect(updateSpy).toHaveBeenCalledWith(7, expect.anything());
      expect(navigateSpy).not.toHaveBeenCalled();
      expect(statusText(fixture)).toBe('Saved');
    });
  });

  describe('saved state', () => {
    it('says nothing on a new encounter nobody has touched', () => {
      const { fixture, component } = setup(null);

      expect(statusText(fixture)).toBe('');
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('says Saved for a loaded encounter', () => {
      const { fixture } = setupLoaded();

      expect(statusText(fixture)).toBe('Saved');
    });

    it.each([
      ['the name', '.builder__name-input'],
      ['the notes', '#encounter-notes'],
    ])('turns into Unsaved changes while %s is being typed', (_field, selector) => {
      const { fixture } = setupLoaded({ description: 'Fog' });

      typeInto(fixture, selector, 'Ambush at the ford');

      expect(statusText(fixture)).toBe('Unsaved changes');
    });

    it('turns into Unsaved changes when the roster changes', () => {
      const { fixture, component } = setupLoaded();

      component.draft.add(scout, 1);

      expect(statusText(fixture)).toBe('Unsaved changes');
    });

    it('says Saved again once an edit is taken back', () => {
      const { fixture } = setupLoaded();

      typeInto(fixture, '.builder__name-input', 'Goblin Ambush 2');
      typeInto(fixture, '.builder__name-input', 'Goblin Ambush');

      expect(statusText(fixture)).toBe('Saved');
    });

    it('keeps an edit made while a save is on its way, and still calls it unsaved', () => {
      const { fixture, component, encounterService } = setupLoaded();
      const answer = new Subject<EncounterResponse>();
      vi.spyOn(encounterService, 'updateEncounter').mockReturnValue(answer);
      typeInto(fixture, '.builder__name-input', 'First');
      component.onSave();

      typeInto(fixture, '.builder__name-input', 'Second');
      answer.next(buildEncounterResponse({ id: 7, name: 'First' }));

      expect(component.draft.name()).toBe('Second');
      expect(statusText(fixture)).toBe('Unsaved changes');
    });

    it('says a save failed and keeps what was on screen', () => {
      const { fixture, component, encounterService } = setupLoaded({ description: 'Fog' });
      vi.spyOn(encounterService, 'updateEncounter').mockReturnValue(throwError(() => new Error('boom')));
      typeInto(fixture, '#encounter-notes', 'Rain');

      component.onSave();

      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-save-problem').textContent).toContain("Couldn't save. Your changes are still here.");
      expect(component.draft.description()).toBe('Rain');
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('replaces the failure message with Unsaved changes on the next edit', () => {
      const { fixture, component, encounterService } = setupLoaded({ description: 'Fog' });
      vi.spyOn(encounterService, 'updateEncounter').mockReturnValue(throwError(() => new Error('boom')));
      typeInto(fixture, '#encounter-notes', 'Rain');
      component.onSave();

      typeInto(fixture, '#encounter-notes', 'Rain and fog');

      expect(statusText(fixture)).toBe('Unsaved changes');
    });

    it('saves again from the message, and keeps rows that were taken out until it works', () => {
      const { fixture, component, encounterService } = setupLoaded();
      component.draft.add(scout, 2);
      component.draft.step(scout.id, -1);
      component.draft.step(scout.id, -1);
      component.draft.description.set('Rain');
      vi.spyOn(encounterService, 'updateEncounter')
        .mockReturnValueOnce(throwError(() => new Error('boom')))
        .mockReturnValueOnce(of(buildEncounterResponse({ id: 7 })));
      component.onSave();
      fixture.detectChanges();
      expect(component.draft.rows()).toHaveLength(1);

      document.body.append(fixture.nativeElement);
      fixture.nativeElement.querySelector('app-save-problem button').click();

      expect(document.activeElement?.className).toContain('builder__save');
      fixture.nativeElement.remove();
      expect(component.draft.rows()).toHaveLength(0);
      expect(statusText(fixture)).toBe('Saved');
    });
  });

  describe('clearing', () => {
    const environment: EnvironmentResponse = {
      id: 9, name: 'Collapsing Bridge', tier: 1, environmentType: 'TRAVERSAL', isOfficial: false,
      isPublic: false, expansionId: 1, createdAt: '2026-01-01T00:00:00', lastModifiedAt: '2026-01-01T00:00:00',
    };

    it('tells the server to remove the environment and empty the notes', () => {
      const { component, encounterService } = setupLoaded({ environmentId: 9, environment, description: 'Old notes' });
      const update = vi.spyOn(encounterService, 'updateEncounter').mockReturnValue(of(buildEncounterResponse({ id: 7 })));

      component.draft.setEnvironment(undefined);
      component.draft.description.set('');
      component.onSave();

      expect(update).toHaveBeenCalledWith(7, expect.objectContaining({ description: '', clearEnvironment: true }));
      expect(component.saveStatus()).toBe('saved');
    });

    it('leaves an attached environment in place', () => {
      const { component, encounterService } = setupLoaded({ environmentId: 9, environment });
      const update = vi.spyOn(encounterService, 'updateEncounter').mockReturnValue(of(buildEncounterResponse({ id: 7 })));

      component.onSave();

      expect(update).toHaveBeenCalledWith(7, expect.objectContaining({ environmentId: 9, clearEnvironment: false }));
    });

    it('never sends a campaign, which the server would refuse from a former GM', () => {
      const { component, encounterService } = setupLoaded({ campaignId: 3 });
      const update = vi.spyOn(encounterService, 'updateEncounter').mockReturnValue(of(buildEncounterResponse({ id: 7 })));

      component.onSave();

      expect(update.mock.calls[0][1]).not.toHaveProperty('campaignId');
    });
  });

  describe('first save', () => {
    function savingNewEncounter() {
      const context = setup(null);
      context.fixture.detectChanges();
      const answer = new Subject<EncounterResponse>();
      vi.spyOn(context.encounterService, 'createEncounter').mockReturnValue(answer);
      const navigate = vi.spyOn(context.router, 'navigate').mockResolvedValue(true);
      typeInto(context.fixture, '.builder__name-input', 'Ambush');
      context.fixture.nativeElement.querySelector('.fight__add-notes').click();
      context.fixture.detectChanges();
      context.component.onSave();
      const succeed = () => answer.next(buildEncounterResponse({ id: 42 }));
      return { ...context, navigate, succeed };
    }

    it('stays put when more was typed during the save, then moves once that is saved too', () => {
      const { fixture, component, encounterService, navigate, succeed } = savingNewEncounter();
      vi.spyOn(encounterService, 'updateEncounter').mockReturnValue(of(buildEncounterResponse({ id: 42 })));

      typeInto(fixture, '#encounter-notes', 'Typed during the save');
      succeed();

      expect(navigate).not.toHaveBeenCalled();
      expect(statusText(fixture)).toBe('Unsaved changes');

      component.onSave();

      expect(encounterService.updateEncounter).toHaveBeenCalledWith(
        42, expect.objectContaining({ description: 'Typed during the save' }),
      );
      expect(navigate).toHaveBeenCalledWith(['/encounters/42/edit'], { replaceUrl: true });
    });

    it('lets a waiting navigation go instead of moving to the edit address', async () => {
      const { component, navigate, succeed } = savingNewEncounter();
      const leaving = component.canLeave();

      succeed();

      await expect(leaving).resolves.toBe(true);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('does not pull the GM back once they have left the page', () => {
      const { fixture, navigate, succeed } = savingNewEncounter();

      fixture.destroy();
      succeed();

      expect(navigate).not.toHaveBeenCalled();
    });
  });

  it('saves once when Save is pressed twice before the screen redraws', () => {
    const { fixture, component, encounterService } = setup(null);
    fixture.detectChanges();
    const create = vi.spyOn(encounterService, 'createEncounter').mockReturnValue(new Subject<EncounterResponse>());
    component.draft.name.set('Ambush');

    component.onSave();
    component.onSave();

    expect(create).toHaveBeenCalledTimes(1);
  });

  describe('leaving', () => {
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    it('lets a saved encounter go without asking', () => {
      const { component } = setupLoaded();

      expect(component.canLeave()).toBe(true);
      expect(unload()).toBe(false);
    });

    it('names the encounter for a GM who signs out, until the page is left', () => {
      const { fixture } = setupLoaded({ name: 'Bridge', description: 'Fog' });
      const changes = TestBed.inject(UnsavedChanges);
      expect(changes.text()).toBe('');

      typeInto(fixture, '#encounter-notes', 'Rain');
      expect(changes.text()).toBe('Encounter: Bridge');

      fixture.destroy();
      expect(changes.text()).toBe('');
    });

    it('warns before the tab closes with unsaved changes', () => {
      const { fixture } = setupLoaded({ description: 'Fog' });

      typeInto(fixture, '#encounter-notes', 'Rain');

      expect(unload()).toBe(true);
    });

    it.each([
      ['confirmed', true],
      ['cancelled', false],
    ] as const)('asks before navigating away, and answers when the question is %s', async (output, leave) => {
      const { fixture, component } = setupLoaded({ description: 'Fog' });
      typeInto(fixture, '#encounter-notes', 'Rain');

      const answer = component.canLeave();
      fixture.detectChanges();
      fixture.debugElement.query(By.directive(ConfirmDialog)).componentInstance[output].emit();
      fixture.detectChanges();

      await expect(answer).resolves.toBe(leave);
      expect(fixture.debugElement.query(By.directive(ConfirmDialog))).toBeNull();
    });
  });

  describe('panes', () => {
    const hidden = (fixture: ComponentFixture<EncounterBuilder>) => {
      fixture.detectChanges();
      return [...fixture.nativeElement.querySelectorAll('.builder__list--hidden')].map(list => list.tagName.toLowerCase());
    };

    it('keeps the bestiary, with its search, while the environments show', () => {
      const { fixture } = setup(null);
      fixture.detectChanges();
      const bestiary = fixture.debugElement.query(By.directive(Bestiary)).componentInstance;

      fixture.nativeElement.querySelector('[aria-label="Choose an environment"]').click();

      expect(hidden(fixture)).toEqual(['app-bestiary']);
      expect(fixture.debugElement.query(By.directive(Bestiary)).componentInstance).toBe(bestiary);
    });

    it('moves focus from "Choose" to the search of the environments', () => {
      const { fixture } = setup(null);
      document.body.append(fixture.nativeElement);
      fixture.detectChanges();
      const choose: HTMLButtonElement = fixture.nativeElement.querySelector('[aria-label="Choose an environment"]');

      choose.focus();
      choose.click();
      fixture.detectChanges();

      expect(document.activeElement?.className).toContain('environments__search');
      fixture.nativeElement.remove();
    });

    it('goes back from the fight to the list that was there', () => {
      const { fixture, component } = setup(null);
      component.pane.set('environments');
      expect(hidden(fixture)).toEqual(['app-bestiary']);

      component.pane.set('fight');

      expect(hidden(fixture)).toEqual(['app-bestiary']);
      expect(component.list()).toBe('environments');
    });

    it('closes "This fight" on Escape wherever the focus is, after what was opened later', () => {
      const { fixture, component } = setup(null);
      const escape = () => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        fixture.detectChanges();
      };
      component.pane.set('fight');
      fixture.detectChanges();
      showBar(fixture, true);
      const later = vi.fn();
      const remove = TestBed.inject(EscapeStack).add(later);

      escape();
      expect(later).toHaveBeenCalled();
      expect(component.pane()).toBe('fight');

      remove();
      escape();
      expect(component.pane()).toBe('adversaries');
    });
  });

  it('uses up no Escape once a wider window shows no sheet', () => {
    const { fixture, component } = setup(null);
    component.pane.set('fight');
    fixture.detectChanges();
    showBar(fixture, false);
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    document.body.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });

  describe('a campaign named in the address', () => {
    it("is the new encounter's, with its party", () => {
      TestBed.overrideProvider(AuthService, { useValue: { user: () => ({ id: 1 }) } });

      const context = setup(null, { campaign: '3' }, [{ id: 3, name: 'Lanterns', gameMasterIds: [1], playerCharacters: [{ level: 5 }] }]);
      context.fixture.detectChanges();
      const draft = context.component.draft;

      expect([draft.campaignId(), draft.partySize(), draft.tier(), draft.hasUnsavedChanges()]).toEqual([3, 1, 3, false]);
    });

    it("is dropped when it is not the GM's", () => {
      TestBed.overrideProvider(AuthService, { useValue: { user: () => ({ id: 1 }) } });

      const context = setup(null, { campaign: '9' }, []);
      context.fixture.detectChanges();

      expect(context.component.draft.campaignId()).toBeUndefined();
    });
  });

  describe('coming back to the page', () => {
    function comeBack(fixture: ComponentFixture<EncounterBuilder>): void {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
    }
    const changedElsewhere = (context: ReturnType<typeof setupLoaded>) => vi.mocked(context.encounterService.getEncounter)
      .mockReturnValue(of(buildEncounterResponse({ id: 7, name: 'Changed elsewhere' })));
    const press = (fixture: ComponentFixture<EncounterBuilder>, text: string) => {
      const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
      buttons.find(button => button.textContent?.trim() === text)!.click();
      fixture.detectChanges();
    };

    it('shows a newer version when nothing is unsaved', () => {
      const context = setupLoaded();
      changedElsewhere(context);

      comeBack(context.fixture);

      expect(context.component.draft.name()).toBe('Changed elsewhere');
      expect(statusText(context.fixture)).toBe('Saved');
    });

    it.each([
      ['Load newer version', 'Changed elsewhere', 'Saved'],
      ['Keep mine', 'Mine', 'Unsaved changes'],
    ])('says so when something is unsaved, until the GM presses "%s"', (button, name, status) => {
      const context = setupLoaded();
      typeInto(context.fixture, '.builder__name-input', 'Mine');
      changedElsewhere(context);
      const update = vi.spyOn(context.encounterService, 'updateEncounter');

      comeBack(context.fixture);
      context.component.onSave();

      expect(context.fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('A newer version was saved elsewhere.');
      expect([update.mock.calls.length, context.component.draft.name()]).toEqual([0, 'Mine']);
      press(context.fixture, button);

      expect(context.fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
      expect(document.activeElement).toBe(context.fixture.nativeElement.querySelector('.builder__save'));
      expect([context.component.draft.name(), statusText(context.fixture)]).toEqual([name, status]);
    });

    it('gives a newer version loaded this way the party of its campaign', () => {
      TestBed.overrideProvider(AuthService, { useValue: { user: () => ({ id: 1 }) } });
      const context = setup('7', {}, [{ id: 3, name: 'Lanterns', gameMasterIds: [1], playerCharacters: [{ level: 5 }] }]);
      vi.spyOn(context.encounterService, 'getEncounter')
        .mockReturnValueOnce(of(buildEncounterResponse({ id: 7 })))
        .mockReturnValue(of(buildEncounterResponse({ id: 7, campaignId: 3 })));
      context.fixture.detectChanges();

      comeBack(context.fixture);

      expect([context.component.draft.campaignId(), context.component.draft.tier()]).toEqual([3, 3]);
    });

    it('shows "saving" from the press on, and sends once however often Save is pressed', () => {
      const context = setupLoaded();
      typeInto(context.fixture, '.builder__name-input', 'Mine');
      const answer = new Subject<EncounterResponse>();
      vi.mocked(context.encounterService.getEncounter).mockReturnValue(answer);
      const update = vi.spyOn(context.encounterService, 'updateEncounter').mockReturnValue(of(buildEncounterResponse({ id: 7 })));

      context.component.onSave();
      context.component.onSave();
      context.fixture.detectChanges();
      expect(context.fixture.nativeElement.querySelector('app-saving-spinner')).not.toBeNull();
      answer.next(buildEncounterResponse({ id: 7 }));
      answer.complete();

      expect(update).toHaveBeenCalledTimes(1);
    });

    it('asks nothing for an encounter that was never saved', () => {
      const context = setup(null);
      context.fixture.detectChanges();
      const get = vi.spyOn(context.encounterService, 'getEncounter');

      comeBack(context.fixture);

      expect(get).not.toHaveBeenCalled();
    });
  });
});
