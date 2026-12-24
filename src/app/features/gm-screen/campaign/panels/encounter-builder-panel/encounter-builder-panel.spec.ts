import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../../core/services/auth.service';
import { CampaignResponse } from '../../../../../shared/models/campaign-api.model';
import { EncounterResponse } from '../../../../../shared/models/encounter-api.model';
import { EncounterRunResponse } from '../../../../../shared/models/encounter-run-api.model';
import { PaginatedResponse } from '../../../../../shared/models/api.model';
import { EncounterRunView } from '../../../../../shared/components/encounter-run/encounter-run-view';
import { CampaignFights } from '../../campaign-fights.service';
import { GmScreenContext } from '../../gm-screen-context.service';
import { encounterEditPath } from '../../../../encounters/encounter-routes';
import { EncounterBuilderPanel } from './encounter-builder-panel';

const ENCOUNTERS_URL = 'http://localhost:8080/api/dh/encounters?page=0&size=100';
const RUNS_URL = 'http://localhost:8080/api/dh/encounter-runs?status=ACTIVE&campaignId=7';
const runUrl = (runId: number) => `http://localhost:8080/api/dh/encounter-runs/${runId}`;
const startRunUrl = (encounterId: number) => `http://localhost:8080/api/dh/encounters/${encounterId}/runs`;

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

function encounter(overrides: Partial<EncounterResponse> = {}): EncounterResponse {
  return {
    id: 10,
    name: 'Ambush at the Ford',
    tier: 2,
    isOfficial: false,
    isPublic: false,
    creatorId: 1,
    adversaries: [],
    adjustmentEasier: false,
    adjustmentTwoPlusSolos: false,
    adjustmentBonusDamage: false,
    adjustmentLowerTier: false,
    adjustmentNoElites: false,
    adjustmentHarder: false,
    suggestedBattlePoints: 11,
    spentBattlePoints: 9,
    createdAt: '',
    lastModifiedAt: '',
    ...overrides,
  };
}

function encountersPage(content: EncounterResponse[]): PaginatedResponse<EncounterResponse> {
  return { content, totalElements: content.length, totalPages: 1, pageSize: 100, currentPage: 0 };
}

function run(overrides: Partial<EncounterRunResponse> = {}): EncounterRunResponse {
  return {
    id: 42,
    encounterId: 10,
    encounterName: 'Ambush at the Ford',
    campaignId: 7,
    startedById: 1,
    status: 'ACTIVE',
    startedAt: '',
    adversaries: [],
    createdAt: '',
    lastModifiedAt: '',
    ...overrides,
  };
}

describe('EncounterBuilderPanel', () => {
  const user = signal({ id: 1 });
  let fixture: ComponentFixture<EncounterBuilderPanel>;
  let component: EncounterBuilderPanel;
  let context: GmScreenContext;
  let httpMock: HttpTestingController;

  function setUp(seedCampaign = true): void {
    TestBed.configureTestingModule({
      imports: [EncounterBuilderPanel],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), GmScreenContext, CampaignFights, { provide: AuthService, useValue: { user } }],
    });
    context = TestBed.inject(GmScreenContext);
    if (seedCampaign) context.setCampaign(campaign());
    httpMock = TestBed.inject(HttpTestingController);
    // The page loads the fights in progress before the tab with this panel is opened.
    TestBed.inject(CampaignFights);
    TestBed.tick();
    if (seedCampaign) httpMock.expectOne(RUNS_URL).flush([]);
    fixture = TestBed.createComponent(EncounterBuilderPanel);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function flushList(encounters: EncounterResponse[], runs: EncounterRunResponse[]): void {
    httpMock.expectOne(ENCOUNTERS_URL).flush(encountersPage(encounters));
    httpMock.expectOne(RUNS_URL).flush(runs);
    fixture.detectChanges();
  }

  /** The panel goes straight to a fight in progress, so this goes back to the list first. */
  function flushListAndGoBack(runs: EncounterRunResponse[]): void {
    flushList([encounter()], runs);
    httpMock.expectOne(runUrl(runs[0].id)).flush(runs[0]);
    component.onBackToList();
    httpMock.expectOne(RUNS_URL).flush(runs);
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });
  afterEach(() => httpMock.verify());

  it('loads the full visible encounter list and this campaign\'s active runs on init', () => {
    setUp();
    flushList([encounter()], []);

    expect(component.encounters()).toHaveLength(1);
  });

  it('tells the page when the fight on screen has ended', () => {
    setUp();
    flushList([encounter()], [run()]);
    const fights = TestBed.inject(CampaignFights);
    expect(fights.inProgress()).toHaveLength(1);

    httpMock.expectOne(runUrl(42)).flush(run({ status: 'COMPLETED' }));
    fixture.detectChanges();

    expect(fights.inProgress()).toEqual([]);
  });

  it('tells the page when a mark in the fight on screen is not saved, and when it is gone', () => {
    setUp();
    flushList([encounter()], [run()]);
    const adversary = { id: 50, label: 'Grub', tokens: 0, displayOrder: 0 } as EncounterRunResponse['adversaries'][number];
    httpMock.expectOne(runUrl(42)).flush(run({ adversaries: [adversary] }));
    fixture.detectChanges();
    const fights = TestBed.inject(CampaignFights);
    const fight = fixture.debugElement.query(By.directive(EncounterRunView)).componentInstance.fight();

    fight.change(50, () => ({ tokens: 2 }));
    httpMock.expectOne(r => r.url.includes('/adversaries/50')).flush('no', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(fights.hasFailedMarks()).toBe(true);

    fight.giveUpFailedChanges();
    fixture.detectChanges();
    expect(fights.hasFailedMarks()).toBe(false);
  });

  it('issues no requests when the campaign id is not yet known', () => {
    setUp(false);
    httpMock.expectNone(ENCOUNTERS_URL);
    httpMock.expectNone(RUNS_URL);
  });

  it("does not filter the encounter list by this campaign's id", () => {
    setUp();
    flushList([encounter({ id: 1, campaignId: 7 }), encounter({ id: 2, campaignId: 9 })], []);

    expect(component.encounters().map(e => e.id)).toEqual([1, 2]);
  });

  it('renders a row per visible encounter', () => {
    setUp();
    flushList([encounter({ id: 1 }), encounter({ id: 2, name: 'Second Wave' })], []);

    expect(fixture.nativeElement.querySelectorAll('app-panel-encounter-row').length).toBe(2);
  });

  it('shows an empty state naming the visibility tiers actually listed', () => {
    setUp();
    flushList([], []);

    expect(fixture.nativeElement.querySelector('.gm-panel__note').textContent).toContain(
      'official, public, or your own encounters',
    );
  });

  it('links "+ New Encounter" to the encounter builder route', () => {
    setUp();
    flushList([], []);

    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a');
    expect(link.getAttribute('href')).toBe('/encounters/new');
  });

  it('opens "+ New Encounter" in a new tab, safely and with a warning in its accessible name', () => {
    // A GM mid-session shouldn't lose their screen to go build something -- but WCAG G201 says an
    // unannounced new-window/tab open is a context change the user must be warned about.
    setUp();
    flushList([], []);

    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener');
    expect(link.getAttribute('aria-label')).toBe('New encounter (opens in a new tab)');
    // The glyph is a visible cue for sighted users; aria-hidden keeps it from being announced a
    // second time on top of the aria-label above.
    const icon = link.querySelector('.eb__new-tab-icon');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
  });

  it('filters the list to encounters matching the search query', () => {
    setUp();
    flushList([encounter({ id: 1, name: 'Goblin Ambush' }), encounter({ id: 2, name: 'Second Wave' })], []);

    const input: HTMLInputElement = fixture.nativeElement.querySelector('#eb-search');
    input.value = 'wave';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const rows = fixture.nativeElement.querySelectorAll('app-panel-encounter-row');
    expect(rows).toHaveLength(1);
  });

  it('shows a no-match message (not the no-encounters message) when a search finds nothing', () => {
    setUp();
    flushList([encounter({ id: 1, name: 'Goblin Ambush' })], []);

    const input: HTMLInputElement = fixture.nativeElement.querySelector('#eb-search');
    input.value = 'nothing-like-this';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.gm-panel__note').textContent).toContain(
      'No encounters match',
    );
  });

  it('does not warn about a capped list under the fetch size', () => {
    setUp();
    flushList([encounter({ id: 1 })], []);

    expect(fixture.nativeElement.querySelector('.eb__cap-note')).toBeFalsy();
  });

  it('warns the list may be capped once it reaches the fetch size', () => {
    setUp();
    flushList(
      Array.from({ length: 100 }, (_, i) => encounter({ id: i + 1 })),
      [],
    );

    expect(fixture.nativeElement.querySelector('.eb__cap-note')).toBeTruthy();
  });

  it('keeps the cap warning visible alongside a "no matches" search result', () => {
    // `atFetchCap` reads the raw fetched list, not the filtered one -- a search narrowing the
    // *visible* rows to zero must not make the cap warning disappear along with them, since the
    // cap is still just as true and the GM still can't be sure this is really "no matches".
    setUp();
    flushList(
      Array.from({ length: 100 }, (_, i) => encounter({ id: i + 1 })),
      [],
    );

    const input: HTMLInputElement = fixture.nativeElement.querySelector('#eb-search');
    input.value = 'nothing-like-this';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.eb__cap-note')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.gm-panel__note').textContent).toContain(
      'No encounters match',
    );
  });

  it('reports a failed load with an announced error and a retry action', () => {
    setUp();
    httpMock.expectOne(ENCOUNTERS_URL).flush('boom', { status: 500, statusText: 'Server Error' });
    // forkJoin cancels the still-open runs request the moment the encounters one errors --
    // drain it via match() (not expectOne().flush(), which throws on an already-cancelled request).
    httpMock.match(RUNS_URL);
    fixture.detectChanges();

    expect(component.loadFailed()).toBe(true);
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeTruthy();
    const retryButton: HTMLButtonElement | null = fixture.nativeElement.querySelector('button');
    expect(retryButton).toBeTruthy();
  });

  it('re-issues the load when the retry button is clicked after a failure', () => {
    setUp();
    httpMock.expectOne(ENCOUNTERS_URL).flush('boom', { status: 500, statusText: 'Server Error' });
    httpMock.match(RUNS_URL);
    fixture.detectChanges();
    expect(component.loadFailed()).toBe(true);

    const retryButton: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    retryButton.click();
    fixture.detectChanges();
    flushList([encounter()], []);

    expect(component.loadFailed()).toBe(false);
    expect(component.encounters()).toHaveLength(1);
  });

  it('passes campaignId when starting a run', () => {
    setUp();
    flushList([encounter()], []);

    fixture.nativeElement.querySelector('app-panel-encounter-row button').click();

    const request = httpMock.expectOne(startRunUrl(10));
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ campaignId: 7 });
    request.flush(run());
  });

  it('shows the run view once a run starts, at compact density with no header', () => {
    setUp();
    flushList([encounter()], []);

    fixture.nativeElement.querySelector('app-panel-encounter-row button').click();
    httpMock.expectOne(startRunUrl(10)).flush(run());
    fixture.detectChanges();
    httpMock.expectOne(runUrl(42)).flush(run());
    fixture.detectChanges();

    const runView = fixture.debugElement.query(By.directive(EncounterRunView));
    expect(runView).toBeTruthy();
    expect(runView.componentInstance.runId()).toBe(42);
    expect(runView.componentInstance.density()).toBe('compact');
    expect(runView.componentInstance.showHeader()).toBe(false);
    expect(fixture.nativeElement.querySelector('.eb__run-name').textContent).toBe('Ambush at the Ford');
    // `EncounterRunView` can't import the route itself (`shared/` never imports from `features/`),
    // so this panel resolves it and passes a plain string -- the Edit control depends on it.
    expect(runView.componentInstance.editHref()).toBe(encounterEditPath(10));

    // `showHeader=false` only hides EncounterRunView's title/standing -- its own
    // RunLifecycleActions still renders, so this panel must not render a
    // second copy alongside it.
    expect(fixture.nativeElement.querySelectorAll('app-run-lifecycle-actions').length).toBe(1);
  });

  it('moves focus to the run heading once a run starts', async () => {
    setUp();
    flushList([encounter()], []);

    fixture.nativeElement.querySelector('app-panel-encounter-row button').click();
    httpMock.expectOne(startRunUrl(10)).flush(run());
    fixture.detectChanges();
    httpMock.expectOne(runUrl(42)).flush(run());
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.eb__run-title')).toBe(document.activeElement);
  });

  it('resumes an existing ACTIVE run instead of starting a second one', () => {
    setUp();
    flushListAndGoBack([run()]);

    fixture.nativeElement.querySelector('app-panel-encounter-row button').click();
    fixture.detectChanges();
    httpMock.expectNone(startRunUrl(10));
    httpMock.expectOne(runUrl(42)).flush(run());
    fixture.detectChanges();

    const runView = fixture.debugElement.query(By.directive(EncounterRunView));
    expect(runView.componentInstance.runId()).toBe(42);
  });

  it('labels an already-active encounter "Resume" instead of "Run"', () => {
    setUp();
    flushListAndGoBack([run()]);

    expect(fixture.nativeElement.querySelector('app-panel-encounter-row button').textContent.trim()).toBe(
      'Resume',
    );
  });

  it('shows an error and stays on the list when starting a run fails', () => {
    setUp();
    flushList([encounter()], []);

    fixture.nativeElement.querySelector('app-panel-encounter-row button').click();
    httpMock.expectOne(startRunUrl(10)).flush('boom', { status: 500, statusText: 'Error' });
    fixture.detectChanges();

    expect(component.startError()).toContain('Ambush at the Ford');
    expect(fixture.debugElement.query(By.directive(EncounterRunView))).toBeFalsy();
  });

  it('returns to the list without ending the run when "Back to list" is clicked', () => {
    setUp();
    flushList([encounter()], [run()]);
    httpMock.expectOne(runUrl(42)).flush(run());
    fixture.detectChanges();

    component.onBackToList();
    httpMock.expectOne(RUNS_URL).flush([run()]);
    fixture.detectChanges();

    expect(fixture.debugElement.query(By.directive(EncounterRunView))).toBeFalsy();
    expect(fixture.nativeElement.querySelector('app-panel-encounter-row')).toBeTruthy();
  });

  it.each([false, true])('leaves a fight with unsaved changes only if the GM agrees (%s)', async agrees => {
    setUp();
    flushList([encounter()], [run()]);
    httpMock.expectOne(runUrl(42)).flush(run());
    fixture.detectChanges();
    const runView = fixture.debugElement.query(By.directive(EncounterRunView)).componentInstance;
    vi.spyOn(runView, 'canLeave').mockReturnValue(Promise.resolve(agrees));

    await component.onBackToList();

    expect(component.activeRun() === null).toBe(agrees);
    httpMock.match(RUNS_URL).forEach(request => request.flush([run()]));
  });

  it('moves focus to the list heading when "Back to list" is clicked', async () => {
    setUp();
    flushList([encounter()], [run()]);
    httpMock.expectOne(runUrl(42)).flush(run());
    fixture.detectChanges();

    component.onBackToList();
    httpMock.expectOne(RUNS_URL).flush([run()]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.eb__search-label')).toBe(document.activeElement);
  });

  it('refreshes the active-run list on "Back to list" so a later Resume targets the current run', () => {
    // The run this panel knew at the last full load (42) can end while it is on screen, and another
    // GM can start a new one (99).
    setUp();
    flushList([encounter()], [run({ id: 42 })]);
    httpMock.expectOne(runUrl(42)).flush(run({ id: 42 }));
    fixture.detectChanges();

    component.onBackToList();
    httpMock.expectOne(RUNS_URL).flush([run({ id: 99 })]);
    fixture.detectChanges();

    fixture.nativeElement.querySelector('app-panel-encounter-row button').click();
    fixture.detectChanges();
    httpMock.expectNone(startRunUrl(10));
    httpMock.expectOne(runUrl(99)).flush(run({ id: 99 }));
    fixture.detectChanges();

    const runView = fixture.debugElement.query(By.directive(EncounterRunView));
    expect(runView.componentInstance.runId()).toBe(99);
  });

  it('ignores a Resume click while the post-Back refresh is still in flight', () => {
    // The GET fired by `onBackToList()` hasn't resolved yet here -- the list of fights is still the
    // pre-Back snapshot. Acting on it now would be exactly the race a GM could hit by clicking
    // Resume in the instant before the fresh list lands.
    setUp();
    flushList([encounter()], [run({ id: 42 })]);
    httpMock.expectOne(runUrl(42)).flush(run({ id: 42 }));
    fixture.detectChanges();

    component.onBackToList();
    fixture.detectChanges();

    fixture.nativeElement.querySelector('app-panel-encounter-row button').click();
    fixture.detectChanges();

    httpMock.expectNone(startRunUrl(10));
    expect(fixture.debugElement.query(By.directive(EncounterRunView))).toBeFalsy();

    // Drain the still-open refresh so `httpMock.verify()` doesn't fail the test.
    httpMock.expectOne(RUNS_URL).flush([run({ id: 42 })]);
  });

  it('falls back to a full reload (never a stale, still-clickable list) when the post-Back refresh fails', () => {
    setUp();
    flushList([encounter()], [run({ id: 42 })]);
    httpMock.expectOne(runUrl(42)).flush(run({ id: 42 }));
    fixture.detectChanges();

    component.onBackToList();
    httpMock.expectOne(RUNS_URL).flush('boom', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    // The failed background refresh falls back to `load()`, which gates the whole list behind
    // `loading` -- there is no frame where a row renders clickable against the stale pre-Back data.
    expect(component.loading()).toBe(true);
    expect(fixture.nativeElement.querySelector('app-panel-encounter-row')).toBeFalsy();

    // That fallback load resolving with fresh data (a new run id, 99, for the same encounter) is
    // what a Resume click afterwards correctly targets -- not the stale 42 from before Back.
    flushList([encounter()], [run({ id: 99 })]);
    fixture.nativeElement.querySelector('app-panel-encounter-row button').click();
    fixture.detectChanges();
    httpMock.expectNone(startRunUrl(10));
    httpMock.expectOne(runUrl(99)).flush(run({ id: 99 }));
    fixture.detectChanges();

    const runView = fixture.debugElement.query(By.directive(EncounterRunView));
    expect(runView.componentInstance.runId()).toBe(99);
  });

  it('carries no open question over from one running fight to another', () => {
    const other = run({ id: 50, encounterId: 11, encounterName: 'Second Wave' });
    setUp();
    flushList([encounter()], [run(), other]);
    httpMock.expectOne(runUrl(42)).flush(run());
    component.openFight(other);
    fixture.detectChanges();
    httpMock.expectOne(runUrl(50)).flush(other);
    component.openFight(run());
    fixture.detectChanges();
    httpMock.expectOne(runUrl(42)).flush(run());
    fixture.detectChanges();

    const buttons: HTMLButtonElement[] = [...fixture.nativeElement.querySelectorAll('app-run-lifecycle-actions button')];
    buttons.find(({ textContent }) => textContent.trim() === 'Restart')!.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-confirm-dialog').textContent).toContain('Restart Ambush at the Ford?');

    component.openFight(other);
    fixture.detectChanges();
    httpMock.expectOne(runUrl(50)).flush(other);

    expect(fixture.nativeElement.querySelector('app-confirm-dialog')).toBeNull();
  });

  describe('when the GM screen opens', () => {
    const newest = run({ id: 50, encounterId: 11, encounterName: 'Second Wave' });
    const shownName = () => fixture.nativeElement.querySelector('.eb__run-name')?.textContent;
    const expectFight = (shown: EncounterRunResponse) => {
      httpMock.expectOne(runUrl(shown.id)).flush(shown);
      expect(shownName()).toBe(shown.encounterName);
    };

    /** Opens the fight with id 42 and loads the page again. */
    function openOlderFightAndReload(): void {
      setUp();
      flushList([encounter()], [newest, run()]);
      expectFight(newest);
      component.openFight(run());
      fixture.detectChanges();
      expectFight(run());

      TestBed.resetTestingModule();
      setUp();
    }

    afterEach(() => user.set({ id: 1 }));

    it('opens the newest fight in progress, without taking the focus', async () => {
      setUp();
      flushList([encounter()], [newest, run()]);
      await fixture.whenStable();

      expectFight(newest);
      expect(document.activeElement).toBe(document.body);
    });

    it('comes back to the fight last open on this device', () => {
      openOlderFightAndReload();
      flushList([encounter()], [newest, run()]);

      expectFight(run());
    });

    it('takes the newest instead when that one was ended or deleted', () => {
      openOlderFightAndReload();
      flushList([encounter()], [newest]);

      expectFight(newest);
    });

    it('shows the list, and no error, when nothing is in progress', () => {
      openOlderFightAndReload();
      flushList([encounter()], []);

      expect(shownName()).toBeUndefined();
      expect(fixture.nativeElement.querySelector('app-panel-encounter-row')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    });

    it("does not follow another user's choice", () => {
      openOlderFightAndReload();
      TestBed.resetTestingModule();
      httpMock.match(() => true);
      user.set({ id: 2 });
      setUp();
      flushList([encounter()], [newest, run()]);

      expectFight(newest);
    });

    it("has no Edit link for another GM's encounter", () => {
      setUp();
      flushList([encounter({ creatorId: 2 })], [run()]);

      expectFight(run());
      expect(component.editHref()).toBeUndefined();
    });
  });
});
