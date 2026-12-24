import { describe, it, expect, afterEach, vi } from 'vitest';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';

import { AuthService } from '../../../core/services/auth.service';
import { SignOut } from '../../../core/services/sign-out.service';
import { EncounterRunView } from './encounter-run-view';
import { RunLifecycleActions } from './components/run-lifecycle-actions/run-lifecycle-actions';
import { RunEnvironmentPanel } from './components/run-environment-panel/run-environment-panel';
import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../../models/encounter-run-api.model';
import { AdversaryApiResponse } from '../../models/adversary-api.model';
import { EnvironmentResponse } from '../../models/environment-api.model';

const runsBaseUrl = 'http://localhost:8080/api/dh/encounter-runs';
const environmentsBaseUrl = 'http://localhost:8080/api/dh/environments';

function buildStatBlock(overrides: Partial<AdversaryApiResponse> = {}): AdversaryApiResponse {
  return { id: 10, name: 'Giant Mosquito', tier: 1, adversaryType: 'SKULK', ...overrides };
}

function buildRunAdversary(overrides: Partial<EncounterRunAdversaryResponse> = {}): EncounterRunAdversaryResponse {
  return {
    id: 1,
    adversaryId: 10,
    adversary: buildStatBlock(),
    hitPointsMarked: 0,
    hitPointMax: 3,
    stressMarked: 0,
    stressMax: 2,
    tokens: 0,
    isDefeated: false,
    displayOrder: 0,
    ...overrides,
  };
}

function buildRun(overrides: Partial<EncounterRunResponse> = {}): EncounterRunResponse {
  return {
    id: 5,
    encounterId: 1,
    startedById: 1,
    status: 'ACTIVE',
    startedAt: '2026-01-01T00:00:00Z',
    adversaries: [buildRunAdversary()],
    createdAt: '2026-01-01T00:00:00Z',
    lastModifiedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function buildEnvironment(overrides: Partial<EnvironmentResponse> = {}): EnvironmentResponse {
  return {
    id: 7,
    name: 'Sundered Ruins',
    tier: 1,
    environmentType: 'EXPLORATION',
    difficulty: 11,
    impulses: 'Trap the party, collapse the ceiling',
    potentialAdversaries: 'Skeletons, a Cave Troll',
    isOfficial: true,
    isPublic: true,
    expansionId: 1,
    features: [],
    createdAt: '2026-01-01T00:00:00Z',
    lastModifiedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('EncounterRunView', () => {
  let fixture: ComponentFixture<EncounterRunView>;
  let httpTesting: HttpTestingController;

  function setup(runId = 5): void {
    TestBed.configureTestingModule({
      imports: [EncounterRunView],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });

    fixture = TestBed.createComponent(EncounterRunView);
    fixture.componentRef.setInput('runId', runId);
    httpTesting = TestBed.inject(HttpTestingController);
  }

  function signIn(user: { id: number } | null = { id: 1 }): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (TestBed.inject(AuthService) as any)['currentUser'].set(user);
  }

  function flushRun(run: EncounterRunResponse = buildRun()): void {
    fixture.detectChanges();
    httpTesting.expectOne(`${runsBaseUrl}/${run.id}`).flush(run);
    fixture.detectChanges();
  }

  afterEach(() => {
    httpTesting.verify();
  });

  it('should instantiate with no GmScreenContext provider -- this is the guard against a campaign dependency creeping back in', () => {
    setup();
    expect(() => flushRun()).not.toThrow();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should show a loading state before the run resolves', () => {
    setup();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-card-skeleton')).toBeTruthy();
    httpTesting.expectOne(`${runsBaseUrl}/5`).flush(buildRun());
  });

  it('should render a visible error state, not a permanent spinner, when the run fails to load', () => {
    setup();
    fixture.detectChanges();
    httpTesting.expectOne(`${runsBaseUrl}/5`).flush('boom', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-card-skeleton')).toBeFalsy();
    expect(fixture.nativeElement.querySelector('.error-container')).toBeTruthy();
  });

  it('should render the adversary rows once the run loads', () => {
    setup();
    flushRun();

    expect(fixture.nativeElement.querySelector('app-run-adversary-row')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.stat-row__name').textContent.trim()).toBe('Giant Mosquito');
  });

  describe('header', () => {
    @Component({ template: '<app-encounter-run-view [runId]="5"><b>Mill cellar</b></app-encounter-run-view>', imports: [EncounterRunView] })
    class Host {}

    it("should show what the host puts in it, also while the fight loads and when that fails, and keep the focus", async () => {
      setup();
      fixture.destroy();
      const host = TestBed.createComponent(Host);
      document.body.append(host.nativeElement);
      const header = () => host.nativeElement.querySelector('.run-view__header');
      host.detectChanges();
      expect(header().textContent).toBe('Mill cellar');

      httpTesting.expectOne(`${runsBaseUrl}/5`).flush('boom', { status: 500, statusText: 'Server Error' });
      host.detectChanges();
      expect(header().textContent).toBe('Mill cellar');

      host.nativeElement.querySelector('.run-view > button').click();
      await host.whenStable();
      httpTesting.expectOne(`${runsBaseUrl}/5`).flush(buildRun());
      host.detectChanges();
      expect(header().textContent).toContain('End fight');
      expect(document.activeElement).toBe(header());
      host.nativeElement.remove();
    });
  });

  it.each([undefined, 7])('should say that a fight has no adversaries (environment %s)', environmentId => {
    setup();
    flushRun(buildRun({ adversaries: [], environmentId }));
    if (environmentId) httpTesting.expectOne(r => r.url === `${environmentsBaseUrl}/7`).flush(buildEnvironment());

    expect(fixture.nativeElement.querySelector('.run-view__empty').textContent).toBe('No adversaries in this fight.');
  });

  describe('density', () => {
    it('should not apply the compact modifier by default', () => {
      setup();
      flushRun();

      const list = fixture.nativeElement.querySelector('.run-view__adversaries');
      expect(list.classList.contains('run-view__adversaries--compact')).toBe(false);
    });

    it('should apply the compact modifier when density is compact', () => {
      setup();
      fixture.componentRef.setInput('density', 'compact');
      flushRun();

      const list = fixture.nativeElement.querySelector('.run-view__adversaries');
      expect(list.classList.contains('run-view__adversaries--compact')).toBe(true);
    });

    it('should render the adversary list as an explicit role="list" container, matching the party-list pattern', () => {
      // A plain div, not a <ul> -- its direct children are component selectors
      // (<app-run-environment-panel>, <app-run-adversary-row>), not <li> elements, which a native
      // <ul> may not contain. See `encounter-run-view.html`'s comment on this element.
      setup();
      flushRun();

      const list = fixture.nativeElement.querySelector('.run-view__adversaries');
      expect(list.tagName).toBe('DIV');
      expect(list.getAttribute('role')).toBe('list');
    });

    it('should give every direct child of the list container role="listitem", so AT can compute list position correctly', () => {
      setup();
      flushRun(
        buildRun({
          environmentId: 7,
          adversaries: [buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, adversaryId: 10 })],
        }),
      );
      httpTesting.expectOne(r => r.url === `${environmentsBaseUrl}/7`).flush(buildEnvironment());
      fixture.detectChanges();

      const list = fixture.nativeElement.querySelector('.run-view__adversaries');
      const children = Array.from<Element>(list.children);
      expect(children.length).toBe(3); // the environment panel + 2 adversary rows
      expect(children.every(el => el.getAttribute('role') === 'listitem')).toBe(true);
    });
  });

  describe('marking HP', () => {
    // The HP/Stress pip trackers live in the expanded detail panel now (see `run-adversary-row`'s
    // doc comment for why), so every one of these tests expands the row first -- exactly what a
    // GM has to do in the real app to reach them.
    function expandFirstRow(): void {
      fixture.nativeElement.querySelector('.stat-row__toggle').click();
      fixture.detectChanges();
    }

    it('should PATCH the absolute value, not a delta', () => {
      setup();
      flushRun();
      expandFirstRow();

      const boxes = fixture.nativeElement.querySelectorAll('.resource-box');
      boxes[1].click();
      fixture.detectChanges();

      const req = httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`);
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ hitPointsMarked: 2 });
      req.flush(buildRun({ adversaries: [buildRunAdversary({ hitPointsMarked: 2 })] }));
    });

    it('should let the GM toggle defeat back off via the Revive action in the expanded detail', () => {
      setup();
      flushRun(buildRun({ adversaries: [buildRunAdversary({ hitPointsMarked: 3, isDefeated: true })] }));
      expandFirstRow();

      const revive = fixture.nativeElement.querySelector('.run-detail__defeat-toggle-btn');
      expect(revive.textContent.trim()).toBe('Revive');
      revive.click();
      fixture.detectChanges();

      const req = httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`);
      expect(req.request.body).toEqual({ isDefeated: false });
      req.flush(buildRun({ adversaries: [buildRunAdversary({ hitPointsMarked: 3, isDefeated: false })] }));
    });

    it('should let the GM mark an adversary defeated directly, without first maxing out HP -- the standalone control regression', () => {
      // A prior round of trimming removed the standalone "Mark Defeated" control on the (wrong)
      // assumption that marking the last HP box covered every path to a fresh defeat. It doesn't:
      // a GM narrating a surrender or a retreat needs to mark defeat without touching HP at all.
      setup();
      flushRun(buildRun({ adversaries: [buildRunAdversary({ hitPointsMarked: 1, hitPointMax: 5, isDefeated: false })] }));
      expandFirstRow();

      const markDefeated = fixture.nativeElement.querySelector('.run-detail__defeat-toggle-btn');
      expect(markDefeated.textContent.trim()).toBe('Mark Defeated');
      markDefeated.click();
      fixture.detectChanges();

      const req = httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`);
      // The PATCH carries only isDefeated -- hitPointsMarked is never touched by this control.
      expect(req.request.body).toEqual({ isDefeated: true });
      req.flush(buildRun({ adversaries: [buildRunAdversary({ hitPointsMarked: 1, hitPointMax: 5, isDefeated: true })] }));
      fixture.detectChanges();

      // The HP tracker's marked count is exactly what it was before -- untouched by the toggle.
      expect(fixture.nativeElement.querySelectorAll('.resource-box--marked').length).toBe(1);
    });

    it.each([
      { name: 'defeats an adversary with the last circle', marked: 2, defeated: false, click: 3, sent: [{ hitPointsMarked: 3 }, { isDefeated: true }] },
      { name: 'clears Defeated when the last mark is taken off', marked: 3, defeated: true, click: 3, sent: [{ hitPointsMarked: 2 }, { isDefeated: false }] },
      { name: 'leaves Defeated alone while HP changes below full', marked: 1, defeated: true, click: 2, sent: [{ hitPointsMarked: 2 }] },
    ])('$name', ({ marked, defeated, click, sent }) => {
      setup();
      flushRun(buildRun({ adversaries: [buildRunAdversary({ hitPointsMarked: marked, isDefeated: defeated })] }));
      expandFirstRow();

      fixture.nativeElement.querySelectorAll('.resource-box')[click - 1].click();

      for (const body of sent) {
        const req = httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`);
        expect(req.request.body).toEqual(body);
        req.flush(buildRun());
      }
    });

    it('should keep the mark and say on the row that it was not saved, until a retry works', () => {
      setup();
      flushRun();
      expandFirstRow();
      const boxes = fixture.nativeElement.querySelectorAll('.resource-box');
      boxes[1].click();
      httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`).flush('boom', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      const row = fixture.nativeElement.querySelector('app-run-adversary-row');
      expect(row.querySelectorAll('.resource-box--marked').length).toBe(2);
      expect(row.querySelector('[role="alert"]').textContent).toBe('Not saved: HP');

      row.querySelector('.save-problem__retry').click();
      httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`).flush(buildRun({ adversaries: [buildRunAdversary({ hitPointsMarked: 2 })] }));
      fixture.detectChanges();

      expect(row.querySelectorAll('.resource-box--marked').length).toBe(2);
      expect(row.querySelector('[role="alert"]')).toBeNull();
    });
  });

  it('should take the fight off the screen when nobody is signed in any more, and bring it back', () => {
    setup();
    signIn();
    flushRun();
    fixture.nativeElement.querySelectorAll('.resource-box')[1].click();
    httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`).flush('no', { status: 401, statusText: 'Unauthorized' });

    signIn(null);
    fixture.detectChanges();
    httpTesting.expectOne(`${runsBaseUrl}/5`).flush('no', { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Giant Mosquito');
    expect(fixture.nativeElement.querySelector('app-card-error')).toBeTruthy();

    signIn();
    flushRun();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toBe('Not saved: HP');
  });

  describe('leaving', () => {
    const save = () => httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`);
    const press = (selector: string) => {
      fixture.nativeElement.querySelector(selector).click();
      fixture.detectChanges();
    };

    function failMark(): void {
      setup();
      signIn();
      flushRun();
      fixture.nativeElement.querySelectorAll('.resource-box')[1].click();
      save().flush('boom', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
    }

    it('should still save the last clicks and a note typed just before', () => {
      vi.useFakeTimers();
      setup();
      flushRun();
      fixture.nativeElement.querySelectorAll('.resource-box')[1].click();
      const note: HTMLTextAreaElement = fixture.nativeElement.querySelector('textarea');
      note.value = 'Typed last';
      note.dispatchEvent(new Event('input'));

      expect(fixture.componentInstance.canLeave()).toBe(true);
      fixture.destroy();
      vi.advanceTimersByTime(500);
      vi.useRealTimers();

      save().flush(buildRun());
      const second = save();
      expect(second.request.body).toEqual({ note: 'Typed last' });
      second.flush(buildRun());
    });

    it('should name what could not be saved, and keep it when the GM stays', async () => {
      failMark();

      const canLeave = fixture.componentInstance.canLeave();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.dialog-message').textContent).toContain('Giant Mosquito (HP)');
      press('.dialog-btn--cancel');

      expect(await canLeave).toBe(false);
      expect(fixture.nativeElement.querySelectorAll('.resource-box--marked').length).toBe(2);
    });

    it('should take the failed marks off when the GM leaves all the same', async () => {
      failMark();

      const canLeave = fixture.componentInstance.canLeave();
      fixture.detectChanges();
      press('.dialog-btn--confirm');

      expect(await canLeave).toBe(true);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('.resource-box--marked').length).toBe(0);
    });

    it('should also name a change that fails while it asks', () => {
      failMark();
      fixture.componentInstance.onTokensAdded(1, 1);
      fixture.componentInstance.canLeave();
      fixture.detectChanges();
      save().flush('boom', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.dialog-message').textContent).toContain('Giant Mosquito (HP, Tokens)');
    });

    it('should not ask after signing out, and keep the failed marks', () => {
      failMark();
      signIn(null);

      expect(fixture.componentInstance.canLeave()).toBe(true);
      signIn();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toBe('Not saved: HP');
    });

    it('should not ask while the GM is signing out, and say that the fight was not ended', async () => {
      failMark();
      TestBed.inject(SignOut).isUnderway.set(true);

      expect(await fixture.componentInstance.mayEnd()).toBe(false);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.dialog-message')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('This fight was not ended');
    });

    it('should ask before the fight is ended, and not end it when the GM stays', async () => {
      failMark();

      press('app-run-lifecycle-actions button');
      await fixture.whenStable();
      press('.dialog-btn--cancel');
      await new Promise(resolve => setTimeout(resolve));
      fixture.detectChanges();

      httpTesting.expectNone(`${runsBaseUrl}/5/complete`);
      expect(fixture.nativeElement.querySelector('app-run-lifecycle-actions button').disabled).toBe(false);
    });

    it('should not end the fight when the GM has left before a mark turns out to have failed', async () => {
      setup();
      flushRun();
      fixture.nativeElement.querySelectorAll('.resource-box')[1].click();
      const mark = save();
      press('app-run-lifecycle-actions button');
      const fight = fixture.componentInstance.fight();
      fixture.destroy();

      mark.flush('boom', { status: 500, statusText: 'Server Error' });
      await new Promise(resolve => setTimeout(resolve));

      httpTesting.expectNone(`${runsBaseUrl}/5/complete`);
      expect(fight.underway()).toBeNull();
      expect(fight.hasFailedChanges()).toBe(true);
      expect(fight.endCalledOff()).toBe(true);
    });

    it('should say that the fight was not ended when the GM comes back to it, until it is dismissed', () => {
      setup();
      flushRun();
      fixture.componentInstance.fight().endCalledOff.set(true);
      fixture.detectChanges();
      const messages = fixture.nativeElement.querySelector('.run-view__messages');
      expect(messages.textContent).toContain('This fight was not ended');

      messages.querySelector('button').click();
      fixture.detectChanges();
      expect(messages.textContent.trim()).toBe('');
    });

    it('should not say that when the GM chose to stay', async () => {
      failMark();
      press('app-run-lifecycle-actions button');
      await fixture.whenStable();
      press('.dialog-btn--cancel');
      await new Promise(resolve => setTimeout(resolve));

      expect(fixture.componentInstance.fight().endCalledOff()).toBe(false);
    });

    it('should give nothing up when a host only asks', async () => {
      failMark();
      const answer = fixture.componentInstance.mayLeave();
      fixture.detectChanges();
      press('.dialog-btn--confirm');

      expect(await answer).toBe(true);
      expect(fixture.componentInstance.fight().hasFailedChanges()).toBe(true);
    });
  });

  describe('a fight that was in progress before the GM pressed Start', () => {
    const messages = () => fixture.nativeElement.querySelector('.run-view__messages');
    const pressIn = async (selector: string) => {
      fixture.nativeElement.querySelector(selector).click();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    beforeEach(() => {
      setup();
      flushRun(buildRun({ encounterName: 'Ambush at the Ford', adversaries: [buildRunAdversary({ hitPointsMarked: 2 })] }));
      fixture.componentInstance.fight().checkForEarlierMarks(buildRun({ adversaries: [buildRunAdversary({ hitPointsMarked: 2 })] }));
      fixture.detectChanges();
    });

    it('should offer to restart it, but ask first', async () => {
      document.body.append(fixture.nativeElement);
      await pressIn('.run-view__messages button');
      const dialog = fixture.nativeElement.querySelector('app-confirm-dialog');
      expect(dialog.textContent).toContain('Restart Ambush at the Ford?');
      expect(dialog.textContent).toContain('Adversaries added during the fight are taken out.');

      await pressIn('.dialog-btn--cancel');
      httpTesting.expectNone(`${runsBaseUrl}/5/reset`);
      expect(messages().textContent).toContain('its marks are still here');

      await pressIn('.run-view__messages button');
      await pressIn('.dialog-btn--confirm');
      httpTesting.expectOne(`${runsBaseUrl}/5/reset`).flush(buildRun({ adversaries: [buildRunAdversary({ id: 9 })] }));
      fixture.detectChanges();
      expect(messages().textContent.trim()).toBe('');
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.run-view__header'));
    });

    it('should say why the restart failed, and keep the marks', async () => {
      await pressIn('.run-view__messages button');
      await pressIn('.dialog-btn--confirm');
      httpTesting.expectOne(`${runsBaseUrl}/5/reset`).flush('no', { status: 400, statusText: 'Bad Request' });
      flushRun(buildRun({ encounterName: 'Ambush at the Ford', adversaries: [buildRunAdversary({ hitPointsMarked: 2 })] }));
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain("Ambush at the Ford can't be restarted.");
      expect(messages().textContent).toContain('its marks are still here');
    });

    it('should say it until it is dismissed, or the GM has left the fight', async () => {
      const fight = fixture.componentInstance.fight();
      await pressIn('.run-view__messages button:last-of-type');
      expect(fight.earlierText()).toBe('');

      fight.earlierText.set('This fight was already in progress.');
      fixture.destroy();
      expect(fight.earlierText()).toBe('');
    });
  });

  it('should show a fight that has ended with its marks, which cannot be changed', () => {
    setup();
    flushRun(buildRun({ status: 'COMPLETED', adversaries: [buildRunAdversary({ hitPointsMarked: 2 })] }));

    expect(fixture.nativeElement.querySelectorAll('.resource-box--marked').length).toBe(2);
    expect(fixture.nativeElement.querySelector('.resource-box').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('app-run-lifecycle-actions').textContent).toContain('Reopen');
  });

  it('should say that the fight was ended somewhere else, and take no more marks', () => {
    setup();
    flushRun();
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    httpTesting.expectOne(`${runsBaseUrl}/5`).flush(buildRun({ status: 'COMPLETED' }));
    fixture.detectChanges();

    const messages = fixture.nativeElement.querySelector('.run-view__messages');
    expect(messages.textContent).toContain('This fight was ended somewhere else.');
    expect(fixture.nativeElement.querySelector('.resource-box').disabled).toBe(true);

    messages.querySelector('button').click();
    fixture.detectChanges();
    expect(messages.textContent.trim()).toBe('');
  });

  describe('tokens', () => {
    it('should increment from 0 with no maximum', () => {
      setup();
      flushRun(buildRun({ adversaries: [buildRunAdversary({ tokens: 5 })] }));

      // The +/- controls live in the expanded detail now -- the row itself only shows the count.
      fixture.nativeElement.querySelector('.stat-row__toggle').click();
      fixture.detectChanges();
      const [, incrementBtn] = fixture.nativeElement.querySelectorAll('.run-detail__token-btn');
      incrementBtn.click();
      fixture.detectChanges();

      const req = httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`);
      expect(req.request.body).toEqual({ tokens: 6 });
      req.flush(buildRun({ adversaries: [buildRunAdversary({ tokens: 6 })] }));
    });
  });

  it('should pass on that the GM wants the other fight of this encounter', () => {
    setup();
    flushRun();
    const opened = vi.fn();
    fixture.componentInstance.otherFightOpened.subscribe(opened);

    fixture.debugElement.query(By.directive(RunLifecycleActions)).componentInstance.otherFightOpened.emit(buildRun({ id: 9 }));

    expect(opened).toHaveBeenCalledWith(buildRun({ id: 9 }));
  });

  // The environment fetch/render/error/retry behaviour is `RunEnvironmentPanel`'s own concern and
  // is covered in its spec. This just checks the parent renders it (or not) with the right input.
  describe('RunEnvironmentPanel wiring', () => {
    it('should render the environment panel with the run environmentId when the run has one', () => {
      setup();
      flushRun(buildRun({ environmentId: 7 }));

      const panel = fixture.debugElement.query(By.directive(RunEnvironmentPanel));
      expect(panel).toBeTruthy();
      expect(panel.componentInstance.environmentId()).toBe(7);

      // Draining the panel's own HTTP call (triggered by its own input effect) keeps this spec's
      // httpTesting.verify() clean -- asserting on the request itself is RunEnvironmentPanel's
      // own spec's concern.
      httpTesting.expectOne(r => r.url === `${environmentsBaseUrl}/7`).flush(buildEnvironment());
    });

    it('should show a plain empty state, not a faded panel, when the run has no environment', () => {
      setup();
      flushRun();

      expect(fixture.nativeElement.querySelector('app-run-environment-panel')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('.run-view__no-environment').textContent.trim()).toBe(
        'No environment set for this encounter.',
      );
    });

    it('should pass density through to the environment row, matching the adversary rows', () => {
      setup();
      fixture.componentRef.setInput('density', 'compact');
      flushRun(buildRun({ environmentId: 7 }));

      const panel = fixture.debugElement.query(By.directive(RunEnvironmentPanel));
      expect(panel.componentInstance.density()).toBe('compact');

      httpTesting.expectOne(r => r.url === `${environmentsBaseUrl}/7`).flush(buildEnvironment());
    });

    it('should render the environment as the first row in the shared list, alongside the adversaries', () => {
      setup();
      flushRun(buildRun({ environmentId: 7 }));
      httpTesting.expectOne(r => r.url === `${environmentsBaseUrl}/7`).flush(buildEnvironment());
      fixture.detectChanges();

      const list = fixture.nativeElement.querySelector('.run-view__adversaries');
      const firstRow = list.querySelector('.stat-row__item');
      expect(firstRow.classList.contains('stat-row__item--environment')).toBe(true);
    });
  });
});
