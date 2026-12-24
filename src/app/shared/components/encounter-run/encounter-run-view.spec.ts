import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { of } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { SignOut } from '../../../core/services/sign-out.service';
import { EscapeStack } from '../../services/escape-stack.service';
import { ScreenLayout } from '../../services/screen-layout.service';
import { DiceRollerService } from '../../../core/services/dice-roller.service';
import { EncounterRunView } from './encounter-run-view';
import { FIGHT_FEAR } from './fight-fear';
import { RunFoot } from './components/run-foot/run-foot';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { EnvironmentResponse } from '../../models/environment-api.model';
import { buildMinions, buildRun, buildRunAdversary } from '../../testing/build-fight';

const runsBaseUrl = 'http://localhost:8080/api/dh/encounter-runs';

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

  const roster = () => fixture.nativeElement.querySelector('app-run-roster');
  const stage = () => fixture.nativeElement.querySelector('app-run-stage');
  const names = () => [...roster().querySelectorAll('.roster__environment-name, .row__name')].map(name => name.textContent.trim());
  const openName = () => stage().querySelector('h3').textContent;
  const circles = (label: string, place: Element = fixture.nativeElement): HTMLButtonElement[] =>
    [...place.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${label}"] button`)];
  const marked = (label: string, place: Element) => circles(label, place).filter(({ classList }) => classList.contains('resource-box--marked')).length;
  const press = (selector: string) => {
    fixture.nativeElement.querySelector(selector).click();
    fixture.detectChanges();
  };

  /** Expects these saves for an adversary, one after the other, and answers them with what is on screen. */
  function answerSaves(bodies: object[], adversaryId = 1): void {
    for (const body of bodies) {
      const save = httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/${adversaryId}`);
      expect(save.request.body).toEqual(body);
      save.flush(fixture.componentInstance.run()!);
    }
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
      expect(header().firstElementChild.textContent).toBe('Mill cellar');
      expect(document.activeElement).toBe(header());
      host.nativeElement.remove();
    });
  });

  it.each([true, false])('should be laid out for a phone: %s', matches => {
    const observe = vi.spyOn(BreakpointObserver.prototype, 'observe').mockReturnValue(of({ matches, breakpoints: {} }));
    setup();
    observe.mockRestore();
    flushRun();

    expect(fixture.nativeElement.querySelector('.run-view').classList.contains('is-phone')).toBe(matches);
  });

  it('should take the Fear for a spotlight from the counter of the page, and only for a fight of a campaign', () => {
    const fear = signal(3);
    const setFear = vi.fn(() => ({ isDropped: signal(false) }));
    TestBed.configureTestingModule({ providers: [{ provide: FIGHT_FEAR, useValue: { fear, fearFailed: signal(false), setFear } }] });
    setup();
    flushRun(buildRun({ campaignId: 7, adversaries: [buildRunAdversary({ id: 1, spotlightsTaken: 1 }), buildRunAdversary({ id: 2, displayOrder: 1 })] }));

    press('.spotlight__button');

    expect(setFear).toHaveBeenCalledWith(2);
    answerSaves([{ spotlightsTaken: 2 }]);
    flushAgain(buildRun());
    expect(fixture.nativeElement.querySelector('.spotlight__button').textContent).toBe('Spotlight');
    expect(fixture.componentInstance.shown.fear()).toBeUndefined();
  });

  function flushAgain(run: EncounterRunResponse): void {
    fixture.componentInstance.fight().load();
    flushRun(run);
  }

  it.each([undefined, buildEnvironment()])('should say that a fight has no adversaries, with or without an environment', environment => {
    setup();
    flushRun(buildRun({ adversaries: [], environment }));

    expect(roster().textContent).toContain('No adversaries in this fight.');
    expect(stage()?.querySelector('h3').textContent).toBe(environment?.name);
  });

  describe('the roster and the stat block', () => {
    const TWO = [buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1 })];

    it('should show everyone, with the first stat block open', () => {
      setup();
      flushRun(buildRun({ adversaries: TWO, environment: buildEnvironment() }));

      expect(names()).toEqual(['Sundered Ruins', 'Marsh Warden 1', 'Marsh Warden 2']);
      expect(openName()).toBe('Marsh Warden 1');
    });

    it('should open the stat block that the GM presses, and never one by a mark', () => {
      setup();
      flushRun(buildRun({ adversaries: TWO, environment: buildEnvironment() }));

      press('.roster__environment-name');
      expect(openName()).toBe('Sundered Ruins');
      expect(stage().textContent).toContain('Trap the party');

      circles('Marsh Warden 2 HP')[2].click();
      fixture.detectChanges();
      expect(openName()).toBe('Sundered Ruins');
      expect(names()).toEqual(['Sundered Ruins', 'Marsh Warden 1', 'Marsh Warden 2']);
      expect(roster().textContent).toContain('Defeated');
      answerSaves([{ hitPointsMarked: 3 }, { isDefeated: true }], 2);
    });

    it('should show a mark made in the row in the stat block, and the reverse', () => {
      setup();
      flushRun();

      circles('Marsh Warden HP', roster())[1].click();
      circles('Marsh Warden Stress', stage())[0].click();
      fixture.detectChanges();

      for (const place of [roster(), stage()]) {
        expect([marked('Marsh Warden HP', place), marked('Marsh Warden Stress', place)]).toEqual([2, 1]);
      }
      answerSaves([{ hitPointsMarked: 2 }, { stressMarked: 1 }]);

      circles('Marsh Warden Stress', roster())[1].click();
      fixture.detectChanges();
      expect(marked('Marsh Warden Stress', stage())).toBe(2);
      answerSaves([{ stressMarked: 2 }]);
    });

    it('should mark in each of two stat blocks what belongs to it, and keep the focus on the button', async () => {
      setup();
      document.body.append(fixture.nativeElement);
      flushRun(buildRun({ adversaries: TWO }));
      fixture.nativeElement.querySelectorAll('.row__name')[1].click();
      fixture.detectChanges();
      fixture.nativeElement.querySelector('.stage__keep').focus();
      press('.stage__keep');
      await fixture.whenStable();

      expect([...stage().querySelectorAll('h3')].map(name => name.textContent)).toEqual(['Marsh Warden 2', 'Marsh Warden 1']);
      expect(document.activeElement?.textContent?.trim()).toBe('Kept open');

      circles('Marsh Warden 1 HP', stage())[0].click();
      circles('Marsh Warden 2 HP', stage())[1].click();
      fixture.detectChanges();
      expect([marked('Marsh Warden 1 HP', roster()), marked('Marsh Warden 2 HP', roster())]).toEqual([1, 2]);
      answerSaves([{ hitPointsMarked: 1 }], 1);
      answerSaves([{ hitPointsMarked: 2 }], 2);
      fixture.nativeElement.remove();
    });

    it('should agree about the Minions of a kind in the row and each one in the stat block', () => {
      setup();
      flushRun(buildRun({ adversaries: buildMinions(1, 2, 3) }));

      circles('Reed Imp #3 HP', stage())[0].click();
      fixture.detectChanges();
      expect(marked('Reed Imp defeated', roster())).toBe(1);

      circles('Reed Imp defeated', roster())[1].click();
      fixture.detectChanges();
      expect([1, 2, 3].map(number => marked(`Reed Imp #${number} HP`, stage()))).toEqual([1, 0, 1]);
      answerSaves([{ hitPointsMarked: 1 }, { isDefeated: true }], 3);
      answerSaves([{ hitPointsMarked: 1 }, { isDefeated: true }], 1);
    });

    it('should keep the mark and say in both places that it was not saved, until a retry works', () => {
      setup();
      flushRun();
      circles('Marsh Warden HP', roster())[1].click();
      httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`).flush('boom', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      for (const place of [roster(), stage()]) {
        expect(marked('Marsh Warden HP', place)).toBe(2);
        expect(place.querySelector('[role="alert"]').textContent).toBe('Not saved: HP');
      }

      roster().querySelector('.save-problem__retry').click();
      answerSaves([{ hitPointsMarked: 2 }]);
      fixture.detectChanges();
      expect(marked('Marsh Warden HP', roster())).toBe(2);
      expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    });

    it('should send everything again with one button, once more than one thing is not saved', () => {
      const retryAll = () => fixture.nativeElement.querySelector('.run-view__retry');
      const failNext = () => {
        httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`).flush('boom', { status: 500, statusText: 'Server Error' });
        fixture.detectChanges();
      };
      setup();
      flushRun();
      document.body.append(fixture.nativeElement);
      circles('Marsh Warden HP', roster())[1].click();
      circles('Marsh Warden Stress', roster())[0].click();
      failNext();
      expect(retryAll()).toBeNull();
      failNext();
      expect(retryAll().textContent.trim().replace(/\s+/g, ' ')).toBe('Try again 2 not saved');

      const heldEnter = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, cancelable: true });
      retryAll().dispatchEvent(heldEnter);
      expect(heldEnter.defaultPrevented).toBe(true);

      retryAll().focus();
      retryAll().click();
      fixture.detectChanges();
      expect(retryAll()).toBeNull();
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.run-view__header'));

      answerSaves([{ hitPointsMarked: 2 }, { stressMarked: 1 }]);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
      fixture.nativeElement.remove();
    });

    it('should not offer that button in a fight that has ended', () => {
      const adversaries = [buildRunAdversary({ id: 1 }), buildRunAdversary({ id: 2, displayOrder: 1 })];
      setup();
      flushRun(buildRun({ adversaries }));
      for (const id of [1, 2]) {
        fixture.componentInstance.fight().typeNote(id, 'Flees at dawn');
        fixture.componentInstance.fight().saveNote(id);
        httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/${id}`).flush('boom', { status: 500, statusText: 'Server Error' });
      }
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.run-view__retry')).not.toBeNull();

      flushAgain(buildRun({ adversaries, status: 'COMPLETED' }));

      expect(fixture.componentInstance.shown.notSavedCount()).toBe(2);
      expect(fixture.nativeElement.querySelector('.run-view__retry')).toBeNull();
    });

    it('should count tokens without a maximum, and take them away again', () => {
      setup();
      flushRun(buildRun({ adversaries: [buildRunAdversary({ tokens: 5 })] }));

      press('[aria-label="Add a token to Marsh Warden"]');
      press('[aria-label="Remove a token from Marsh Warden"]');

      answerSaves([{ tokens: 6 }, { tokens: 5 }]);
    });

    it('should take an adversary out of the fight without a last mark, and bring it back', () => {
      setup();
      flushRun();

      press('.block__in-or-out');
      expect(roster().textContent).toContain('Out of the fight');
      expect(stage().querySelector('.block__in-or-out').textContent.trim()).toBe('Bring back');
      press('.block__in-or-out');
      expect(roster().textContent).not.toContain('Out of the fight');
      answerSaves([{ isDefeated: true }, { isDefeated: false }]);
    });

    describe('where they show one at a time', () => {
      beforeEach(() => {
        setup();
        document.body.append(fixture.nativeElement);
        flushRun(buildRun({ adversaries: TWO, environment: buildEnvironment() }));
      });

      afterEach(() => fixture.nativeElement.remove());

      it('should show the stat block only while the GM reads it', () => {
        const isShown = () => fixture.nativeElement.querySelector('.run-view__fight').classList.contains('is-reading');
        expect(isShown()).toBe(false);

        press('.row__name');
        expect(isShown()).toBe(true);
        press('.stage__step');
        expect(isShown()).toBe(false);
      });

      it('should put the focus on the way back, and Escape on the name that was open', async () => {
        press('.row__name');
        await fixture.whenStable();
        expect(document.activeElement?.textContent).toBe('Back to roster');

        const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        document.activeElement?.dispatchEvent(escape);
        await fixture.whenStable();
        expect(escape.defaultPrevented).toBe(true);
        expect(fixture.componentInstance.isReading()).toBe(false);
        expect(document.activeElement?.textContent).toBe('Marsh Warden 1');
      });

      it('should close the stat block after what was opened later, wherever the focus is', () => {
        const escape = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        press('.row__name');
        const later = vi.fn();
        const remove = TestBed.inject(EscapeStack).add(later);

        escape();
        expect(later).toHaveBeenCalled();
        expect(fixture.componentInstance.isReading()).toBe(true);

        remove();
        escape();
        expect(fixture.componentInstance.isReading()).toBe(false);
      });

      it('should close the dice of a phone, which would lie over the stat block', () => {
        const dice = TestBed.inject(DiceRollerService);
        dice.isOpen.set(true);
        press('.row__name');
        expect(dice.isOpen()).toBe(true);

        vi.spyOn(TestBed.inject(ScreenLayout), 'isPhone').mockReturnValue(true);
        press('.row__name');
        expect(dice.isOpen()).toBe(false);
      });

      it('should leave Escape to others while the fight is out of reach', () => {
        const earlier = vi.fn();
        TestBed.inject(EscapeStack).add(earlier);
        press('.row__name');
        fixture.nativeElement.setAttribute('inert', '');

        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

        expect(earlier).toHaveBeenCalled();
        expect(fixture.componentInstance.isReading()).toBe(true);
      });

      it('should leave an Escape alone that something else has used', () => {
        press('.row__name');
        const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        escape.preventDefault();
        stage().dispatchEvent(escape);

        expect(fixture.componentInstance.isReading()).toBe(true);
      });

      it('should step through the stat blocks from the scene on, and stop at the ends', () => {
        const [, previous, next] = stage().querySelectorAll('.stage__step');
        previous.click();
        fixture.detectChanges();
        expect(openName()).toBe('Sundered Ruins');
        expect(previous.getAttribute('aria-disabled')).toBe('true');

        previous.click();
        next.click();
        next.click();
        next.click();
        fixture.detectChanges();

        expect(openName()).toBe('Marsh Warden 2');
        expect(next.getAttribute('aria-disabled')).toBe('true');
      });
    });
  });

  it('should take the fight off the screen when nobody is signed in any more, and bring it back', () => {
    setup();
    signIn();
    flushRun();
    circles('Marsh Warden HP')[1].click();
    httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`).flush('no', { status: 401, statusText: 'Unauthorized' });

    signIn(null);
    fixture.detectChanges();
    httpTesting.expectOne(`${runsBaseUrl}/5`).flush('no', { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Marsh Warden');
    expect(fixture.nativeElement.querySelector('app-card-error')).toBeTruthy();

    signIn();
    flushRun();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toBe('Not saved: HP');
  });

  describe('leaving', () => {
    const save = () => httpTesting.expectOne(`${runsBaseUrl}/5/adversaries/1`);
    function failMark(): void {
      setup();
      signIn();
      flushRun();
      circles('Marsh Warden HP')[1].click();
      save().flush('boom', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
    }

    it('should still save the last clicks and a note typed just before', () => {
      vi.useFakeTimers();
      setup();
      flushRun();
      circles('Marsh Warden HP')[1].click();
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
      expect(fixture.nativeElement.querySelector('.dialog-message').textContent).toContain('Marsh Warden (HP)');
      press('.dialog-btn--cancel');

      expect(await canLeave).toBe(false);
      expect(marked('Marsh Warden HP', roster())).toBe(2);
    });

    it('should take the failed marks off when the GM leaves all the same', async () => {
      failMark();

      const canLeave = fixture.componentInstance.canLeave();
      fixture.detectChanges();
      press('.dialog-btn--confirm');

      expect(await canLeave).toBe(true);
      fixture.detectChanges();
      expect(marked('Marsh Warden HP', roster())).toBe(0);
    });

    it('should give back the Fear for a spotlight that was not saved', async () => {
      const fear = signal(8);
      const setFear = (value: number) => {
        fear.set(value);
        return { isDropped: signal(false) };
      };
      TestBed.configureTestingModule({ providers: [{ provide: FIGHT_FEAR, useValue: { fear, fearFailed: signal(false), setFear } }] });
      setup();
      signIn();
      flushRun(buildRun({ campaignId: 7, adversaries: [buildRunAdversary({ id: 1, spotlightsTaken: 1 })] }));
      press('.spotlight__button');
      save().flush('boom', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(fear()).toBe(7);

      const canLeave = fixture.componentInstance.canLeave();
      fixture.detectChanges();
      press('.dialog-btn--confirm');

      expect(await canLeave).toBe(true);
      expect(fear()).toBe(8);
    });

    it('should also name a change that fails while it asks', () => {
      failMark();
      press('[aria-label="Add a token to Marsh Warden"]');
      fixture.componentInstance.canLeave();
      fixture.detectChanges();
      save().flush('boom', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.dialog-message').textContent).toContain('Marsh Warden (HP, Tokens)');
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

      press('app-run-foot .foot__end');
      await fixture.whenStable();
      press('.dialog-btn--cancel');
      await new Promise(resolve => setTimeout(resolve));
      fixture.detectChanges();

      httpTesting.expectNone(`${runsBaseUrl}/5/complete`);
      expect(fixture.nativeElement.querySelector('app-run-foot .foot__end').disabled).toBe(false);
    });

    it('should not end the fight when the GM has left before a mark turns out to have failed', async () => {
      setup();
      flushRun();
      circles('Marsh Warden HP')[1].click();
      const mark = save();
      press('app-run-foot .foot__end');
      const fight = fixture.componentInstance.fight();
      fixture.destroy();

      mark.flush('boom', { status: 500, statusText: 'Server Error' });
      await new Promise(resolve => setTimeout(resolve));

      httpTesting.expectNone(`${runsBaseUrl}/5/complete`);
      expect(fight.underway()).toBeNull();
      expect(fight.hasFailedChanges()).toBe(true);
      expect(fight.endCalledOff()).toBe(true);
    });

    it('should say that the fight was not ended when the GM comes back to it, until it is dismissed', async () => {
      setup();
      flushRun();
      document.body.append(fixture.nativeElement);
      fixture.componentInstance.fight().endCalledOff.set(true);
      fixture.detectChanges();
      const messages = fixture.nativeElement.querySelector('.run-view__messages');
      expect(messages.textContent).toContain('This fight was not ended');

      messages.querySelector('button').focus();
      messages.querySelector('button').click();
      await fixture.whenStable();
      expect(messages.textContent.trim()).toBe('');
      expect(document.activeElement?.textContent).toBe('Back to roster');
      fixture.nativeElement.remove();
    });

    it('should not say that when the GM chose to stay', async () => {
      failMark();
      press('app-run-foot .foot__end');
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

    expect(marked('Marsh Warden HP', roster())).toBe(2);
    expect(fixture.nativeElement.querySelector('.resource-box').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('app-run-foot').textContent).toContain('Reopen');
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

  it('should pass on that the GM wants the other fight of this encounter', () => {
    setup();
    flushRun();
    const opened = vi.fn();
    fixture.componentInstance.otherFightOpened.subscribe(opened);

    fixture.debugElement.query(By.directive(RunFoot)).componentInstance.otherFightOpened.emit(buildRun({ id: 9 }));

    expect(opened).toHaveBeenCalledWith(buildRun({ id: 9 }));
  });
});
