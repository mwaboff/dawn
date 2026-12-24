import { Component, input, output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AuthService } from '../../../../../core/services/auth.service';
import { EncounterSwitcher } from '../../../../../shared/components/encounter-switcher/encounter-switcher';
import { CampaignResponse } from '../../../../../shared/models/campaign-api.model';
import { EncounterRunResponse } from '../../../../../shared/models/encounter-run-api.model';
import { LastFight } from '../../../../../shared/services/last-fight.service';
import { CampaignFights } from '../../campaign-fights.service';
import { GmScreenContext } from '../../gm-screen-context.service';
import { EncounterBuilderPanel } from './encounter-builder-panel';

@Component({ selector: 'app-encounter-switcher', template: '' })
class SwitcherStub {
  readonly runId = input<number | null>();
  readonly editPath = input<(id: number) => string>();
  readonly newPath = input<string>();
  readonly listPath = input<string>();
  readonly density = input<string>();
  readonly opened = output<EncounterRunResponse>();
}

const run = (id: number) => ({ id }) as EncounterRunResponse;

describe('EncounterBuilderPanel', () => {
  const user = signal({ id: 1 });
  const hasLoaded = signal(true);
  const loadFailed = signal(false);
  const inProgress = signal<EncounterRunResponse[]>([]);
  let fixture: ComponentFixture<EncounterBuilderPanel>;

  const switcher = (): SwitcherStub | undefined => fixture.debugElement.query(By.directive(SwitcherStub))?.componentInstance;

  /** Opens the tab, as after a reload of the page. */
  function openTab(before: () => void = () => undefined): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [EncounterBuilderPanel],
      providers: [
        GmScreenContext,
        { provide: CampaignFights, useValue: { hasLoaded, loadFailed, inProgress } },
        { provide: AuthService, useValue: { user } },
      ],
    });
    TestBed.overrideComponent(EncounterBuilderPanel, { remove: { imports: [EncounterSwitcher] }, add: { imports: [SwitcherStub] } });
    TestBed.inject(GmScreenContext).setCampaign({ id: 7 } as CampaignResponse);
    before();
    fixture = TestBed.createComponent(EncounterBuilderPanel);
    fixture.detectChanges();
  }

  function choose(id: number): void {
    switcher()!.opened.emit(run(id));
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    hasLoaded.set(true);
    loadFailed.set(false);
    inProgress.set([run(50), run(42)]);
  });

  afterEach(() => user.set({ id: 1 }));

  it('starts with the newest fight in progress', () => {
    openTab();
    expect(switcher()!.runId()).toBe(50);
  });

  it('shows the fight that was asked for elsewhere, also one that has ended', () => {
    openTab(() => TestBed.inject(LastFight).showOnArrival(7, 99));

    expect(switcher()!.runId()).toBe(99);
  });

  it('comes back to the fight the GM chose on this device', () => {
    openTab();
    choose(42);
    expect(switcher()!.runId()).toBe(42);

    openTab();
    expect(switcher()!.runId()).toBe(42);
  });

  it('does not take a fight it opened by itself for a choice', () => {
    openTab();
    inProgress.set([run(60), run(50)]);

    openTab();
    expect(switcher()!.runId()).toBe(60);
  });

  it('takes the newest when the chosen one has ended, and the list when none is in progress', () => {
    openTab();
    choose(42);
    inProgress.set([run(50)]);
    openTab();
    expect(switcher()!.runId()).toBe(50);

    inProgress.set([]);
    openTab();
    expect(switcher()!.runId()).toBeNull();
  });

  it("does not follow another user's choice", () => {
    openTab();
    choose(42);
    user.set({ id: 2 });
    openTab();

    expect(switcher()!.runId()).toBe(50);
  });

  it.each([hasLoaded, loadFailed])('shows nothing to choose until it is known whether a fight is in progress', isKnown => {
    hasLoaded.set(false);
    inProgress.set([]);
    openTab();
    expect(switcher()).toBeUndefined();
    expect(fixture.nativeElement.textContent).toContain('Loading');

    isKnown.set(true);
    fixture.detectChanges();
    expect(switcher()!.runId()).toBeNull();
  });

  it('stays with the fight on screen when the list changes', () => {
    openTab();
    inProgress.set([run(60)]);
    fixture.detectChanges();

    expect(switcher()!.runId()).toBe(50);
  });
});
