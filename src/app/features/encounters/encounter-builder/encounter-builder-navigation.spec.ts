import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { Observable, Subject, of } from 'rxjs';

import { appConfig } from '../../../app.config';
import { AuthService, UserResponse } from '../../../core/services/auth.service';
import { EncounterService } from '../../../shared/services/encounter.service';
import { AdversaryService } from '../../../shared/services/adversary.service';
import { EnvironmentService } from '../../../shared/services/environment.service';
import { EncounterResponse } from '../../../shared/models/encounter-api.model';

const NAMES: Record<number, string> = { 22: 'Alpha', 23: 'Beta', 42: 'Ambush' };

function encounter(id: number): EncounterResponse {
  return {
    id,
    name: NAMES[id],
    isOfficial: false,
    isPublic: false,
    creatorId: 1,
    adversaries: [],
    partySize: 4,
    adjustmentEasier: false,
    adjustmentTwoPlusSolos: false,
    adjustmentBonusDamage: false,
    adjustmentLowerTier: false,
    adjustmentNoElites: false,
    adjustmentHarder: false,
    suggestedBattlePoints: 14,
    spentBattlePoints: 0,
    createdAt: '2026-01-01T00:00:00',
    lastModifiedAt: '2026-01-01T00:00:00',
  };
}

/** The builder under the app's own routes and router settings, which is where leaving happens. */
describe('Encounter builder navigation', () => {
  let harness: RouterTestingHarness;
  let router: Router;
  let checkSession: ReturnType<typeof vi.fn<() => Observable<UserResponse | null>>>;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
    checkSession = vi.fn<() => Observable<UserResponse | null>>(() => of(null));
    vi.spyOn(TestBed.inject(AuthService), 'checkSession').mockImplementation(checkSession);
    const encounters = TestBed.inject(EncounterService);
    vi.spyOn(encounters, 'getEncounter').mockImplementation(id => of(encounter(id)));
    vi.spyOn(encounters, 'createEncounter').mockReturnValue(of(encounter(42)));
    vi.spyOn(TestBed.inject(AdversaryService), 'getAllAdversaries').mockReturnValue(of([]));
    vi.spyOn(TestBed.inject(EnvironmentService), 'getAllEnvironments').mockReturnValue(of([]));
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    harness = await RouterTestingHarness.create();
  });

  /** Lets navigations and renders finish. Not `whenStable`, which waits on a guard held open. */
  async function settle(): Promise<void> {
    for (let turn = 0; turn < 5; turn++) {
      await new Promise(resolve => setTimeout(resolve));
      harness.detectChanges();
    }
  }

  async function go(url: string): Promise<void> {
    await router.navigateByUrl(url);
    await settle();
  }

  const find = <T extends Element>(selector: string) => harness.fixture.nativeElement.querySelector(selector) as T;
  const nameBox = () => find<HTMLInputElement>('.builder__name-input');
  const notesBox = () => find<HTMLTextAreaElement>('#encounter-notes');
  const status = () => find<HTMLElement>('.builder__state [role="status"]').textContent!.trim();
  const address = () => TestBed.inject(Location).path();

  function type(box: HTMLInputElement | HTMLTextAreaElement, text: string): void {
    box.value = text;
    box.dispatchEvent(new Event('input'));
    harness.detectChanges();
  }

  async function click(label: string): Promise<void> {
    const buttons = [...harness.fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    buttons.find(button => button.textContent!.trim() === label)!.click();
    await settle();
  }

  async function back(): Promise<void> {
    TestBed.inject(Location).back();
    await settle();
  }

  it('keeps what is typed while a first save moves to the edit address', async () => {
    await go('/encounters/new');
    type(nameBox(), 'Ambush');
    const session = new Subject<UserResponse | null>();
    checkSession.mockReturnValueOnce(session);

    await click('Add notes');
    await click('Save');
    const box = notesBox();
    type(box, 'typed during the move');
    session.next(null);
    session.complete();
    await settle();

    expect(address()).toBe('/encounters/42/edit');
    expect(notesBox()).toBe(box);
    expect(box.value).toBe('typed during the move');
    expect(status()).toBe('Unsaved changes');
    expect(TestBed.inject(EncounterService).getEncounter).not.toHaveBeenCalled();
  });

  it('goes where Back points after Stay, with the form that belongs to the address', async () => {
    await go('/encounters/22/edit');
    await go('/encounters');
    await go('/encounters/23/edit');
    await click('Add notes');
    type(notesBox(), 'Rain');

    await back();
    await click('Stay');
    expect(address()).toBe('/encounters/23/edit');
    expect(notesBox().value).toBe('Rain');

    await back();
    await click('Leave');

    expect(address()).toBe('/encounters');
  });

  it('gives a different encounter a fresh form, after asking', async () => {
    await go('/encounters/22/edit');
    await click('Add notes');
    type(notesBox(), 'Rain');

    const moving = router.navigateByUrl('/encounters/23/edit');
    await settle();
    await click('Leave');
    await moving;
    await settle();

    expect(nameBox().value).toBe('Beta');
    expect(notesBox()).toBeNull();
    expect(status()).toBe('Saved');
  });

  it('leaves the menu out on a phone', async () => {
    vi.spyOn(TestBed.inject(BreakpointObserver), 'observe').mockReturnValue(of({ matches: true, breakpoints: {} }));
    await go('/encounters/new');

    expect(find('app-encounter-builder').classList).toContain('page-bare');
  });

  it('gives a blank form to a new encounter started from a saved one', async () => {
    await go('/encounters/22/edit');

    await go('/encounters/new');

    expect(nameBox().value).toBe('');
    expect(status()).toBe('');
  });
});
