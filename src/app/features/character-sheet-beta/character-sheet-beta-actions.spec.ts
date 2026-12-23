import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { NEVER, Observable, Subject, map, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { CharacterSheetService } from '../../core/services/character-sheet.service';
import { DiceRollerService } from '../../core/services/dice-roller.service';
import { FeatureActionResponse } from '../../shared/models/feature-action-api.model';
import { CompanionService } from '../../shared/services/companion.service';
import { TransformationCardService } from '../../shared/services/transformation-card.service';
import { CharacterSheetResponse } from '../create-character/models/character-sheet-api.model';
import { CharacterSheetBeta } from './character-sheet-beta';
import { action, clear, damage, gain, roll, saved, spend } from './utils/actions/testing/action-fixtures';
import { ANSWER_TIMEOUT_MS } from './utils/save-queue';

/** How the sheet carries out what the buttons on its cards say. What they say is up to the rules' own specs. */
describe('CharacterSheetBeta card actions', () => {
  const loaded = {
    id: 1,
    name: 'Wren',
    level: 5,
    ownerId: 1,
    proficiency: 2,
    armorMax: 3,
    armorMarked: 0,
    hitPointMax: 6,
    hitPointMarked: 1,
    stressMax: 6,
    stressMarked: 2,
    hopeMax: 6,
    hopeMarked: 4,
    equippedDomainCardIds: [7],
    vaultDomainCardIds: [],
    featureActionStates: [],
    cardTokens: [],
  } as unknown as CharacterSheetResponse;

  let fixture: ComponentFixture<CharacterSheetBeta>;
  let component: CharacterSheetBeta;
  let service: { getCharacterSheet: ReturnType<typeof vi.fn>; updateCharacterSheet: ReturnType<typeof vi.fn> };
  /** The body of every request that was really sent, in order. */
  let sent: object[];
  /** Answers the requests. Succeeds at once unless a test changes it. */
  let answer: (body: object) => Observable<unknown>;

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function open(
    actions: FeatureActionResponse[],
    sheet: Partial<CharacterSheetResponse> = {},
    viewerId = 1,
  ): void {
    sent = [];
    answer = () => of({});
    const response = {
      ...loaded,
      domainCards: [{ id: 7, name: 'Lantern Wall', features: [{ description: 'Invented.', actions }] }],
      ...sheet,
    } as CharacterSheetResponse;
    service = {
      getCharacterSheet: vi.fn(() => of(response)),
      updateCharacterSheet: vi.fn((_id: number, body: object) => new Observable(subscriber => {
        sent.push(body);
        return answer(body).subscribe(subscriber);
      })),
    };
    TestBed.configureTestingModule({
      imports: [CharacterSheetBeta],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CharacterSheetService, useValue: service },
        { provide: AuthService, useValue: { user: () => ({ id: viewerId }), isAdmin: () => false, isLoggedIn: () => true } },
        { provide: TransformationCardService, useValue: { getAllTransformationCards: () => of([]) } },
        { provide: CompanionService, useValue: { getCompanions: () => of([]) } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '1' } } } },
      ],
    });
    fixture = TestBed.createComponent(CharacterSheetBeta);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const root = () => fixture.nativeElement as HTMLElement;

  function press(text: string): void {
    const button = Array.from(root().querySelectorAll('button')).find(({ textContent }) => textContent?.trim() === text);
    button!.click();
    fixture.detectChanges();
  }

  /** Leaves every request unanswered until the test settles it. */
  function holdAnswers(): Subject<unknown>[] {
    const answers: Subject<unknown>[] = [];
    answer = () => {
      const held = new Subject<unknown>();
      answers.push(held);
      return held;
    };
    return answers;
  }

  /** Waits until a request without an answer counts as failed. The server has `savedMeanwhile` by then. */
  function loseAnswer(savedMeanwhile: Partial<CharacterSheetResponse>): void {
    const before = service.getCharacterSheet.getMockImplementation() as () => Observable<CharacterSheetResponse>;
    service.getCharacterSheet.mockImplementation(() => before().pipe(map(sheet => ({ ...sheet, ...savedMeanwhile }))));
    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
    fixture.detectChanges();
  }

  function rolls() {
    return TestBed.inject(DiceRollerService).history();
  }

  it('saves the cost, the use and the effect of a press in one request', () => {
    open([action([spend('HOPE')], { actionType: 'TOGGLE', usesMax: 1 })]);

    press('Spend 1 Hope');

    expect(sent).toEqual([{
      hopeMarked: 3,
      featureActionStates: [{ cardId: 7, actionId: 41, used: 1, active: true }],
    }]);
    expect(component.markedHope()).toBe(3);
    expect(root().querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true');
  });

  it('says what a press changed and what is left', () => {
    open([action([spend('HOPE')])]);

    press('Spend 1 Hope');

    expect(root().querySelector('app-change-notice')?.textContent).toContain('Spent 1 Hope. 3 left.');
  });

  it('saves a correction made by hand', () => {
    open([action([gain('TOKEN')])], { cardTokens: [{ cardId: 7, tokens: 2 }] });

    root().querySelector<HTMLButtonElement>('[aria-label="One more"]')!.click();
    fixture.detectChanges();

    expect(sent).toEqual([{ cardTokens: [{ cardId: 7, tokens: 3 }] }]);
    expect(root().querySelector('.token-counter__count')?.textContent).toBe('3');
  });

  it('shows no controls on vaulted cards', () => {
    open([action([spend('HOPE')])], { equippedDomainCardIds: [], vaultDomainCardIds: [7] });

    expect(root().querySelector('app-feature-actions')).toBeNull();
  });

  it('names the features only on a card that has several', () => {
    open([action([spend('HOPE')])]);
    expect(root().querySelector('.feature-actions__name')).toBeNull();
    TestBed.resetTestingModule();

    const features = [{ name: 'Raise', description: '', actions: [action([spend('HOPE')])] }, { name: 'Lore', description: '' }];
    open([], { domainCards: [{ id: 7, name: 'Lantern Wall', features }] });
    expect(root().querySelector('.feature-actions__name')?.textContent).toBe('Raise');
  });

  describe('rolls', () => {
    it('shows a roll in the dice tray and saves nothing', () => {
      open([action([damage({ diceType: 'D8' })])]);

      press('Damage (2d8)');

      expect(rolls().map(({ label }) => label)).toEqual(['Lantern Wall Damage']);
      expect(sent).toEqual([]);
    });

    it('clears what the dice show, from a single roll', () => {
      open([action([clear('STRESS', '1d4')])], { stressMarked: 6 });

      press('Clear 1d4 Stress');

      expect(rolls()).toHaveLength(1);
      expect(sent).toEqual([{ stressMarked: 6 - rolls()[0].total }]);
    });

    it('lets someone else roll without saving anything', () => {
      open([action([spend('HOPE'), roll('SPELLCAST')])], {}, 2);

      press('Cast');

      expect(root().querySelectorAll('.action-chip')).toHaveLength(1);
      expect(rolls()).toHaveLength(1);
      expect(sent).toEqual([]);
    });
  });

  describe('a press with a question', () => {
    const storm = [
      action([spend('STRESS', 'any number of Stress')]),
      action([damage({ diceType: 'D6', diceCountExpression: 'the Stress marked' })], { id: 42 }),
    ];

    it('changes nothing until it is answered', () => {
      open(storm);
      press('Mark Stress…');
      expect(sent).toEqual([]);

      press('Mark 1 Stress');

      expect(sent).toEqual([{ stressMarked: 3 }]);
      expect(root().querySelector('app-press-question')).toBeNull();
    });

    it('changes nothing when it is cancelled', () => {
      open(storm);
      press('Mark Stress…');

      press('Cancel');

      expect(root().querySelector('app-press-question')).toBeNull();
      expect(sent).toEqual([]);
    });

    it('offers the number just chosen for the damage after it', () => {
      open(storm);
      press('Mark Stress…');
      root().querySelectorAll<HTMLInputElement>('.amount-picker__number input')[2].click();
      fixture.detectChanges();
      press('Mark 3 Stress');

      press('Damage…');
      press('Roll 3d6');

      expect(rolls()[0].diceResults).toHaveLength(3);
    });

    it('marks a Hit Point once the player confirms', () => {
      open([action([spend('STRESS')])], { stressMarked: 6 });
      press('Mark 1 Stress');

      press('Mark 1 Hit Point');

      expect(sent).toEqual([{ hitPointMarked: 2 }]);
    });
  });

  describe('saving', () => {
    const cost = [action([spend('HOPE')])];

    it('sends a second press once the first one is saved', () => {
      open(cost);
      const answers = holdAnswers();

      press('Spend 1 Hope');
      vi.advanceTimersByTime(500);
      press('Spend 1 Hope');
      expect(component.markedHope()).toBe(2);
      expect(sent).toEqual([{ hopeMarked: 3 }]);

      answers[0].complete();

      expect(sent).toEqual([{ hopeMarked: 3 }, { hopeMarked: 2 }]);
    });

    it('keeps the cost of a press out of a pip that was tapped before it', () => {
      open(cost);
      const answers = holdAnswers();
      component.setResourceMarked('stress', 3);
      press('Spend 1 Hope');
      vi.advanceTimersByTime(800);

      answers[0].complete();

      expect(sent).toEqual([{ hopeMarked: 3 }, { stressMarked: 3 }]);
    });

    it('keeps a pip tapped just before a press that fails', () => {
      open(cost);
      component.setResourceMarked('hope', 3);
      answer = () => throwError(() => new Error('fail'));
      press('Spend 1 Hope');
      answer = () => of({});

      expect(component.markedHope()).toBe(3);
      vi.advanceTimersByTime(800);

      expect(sent).toEqual([{ hopeMarked: 2 }, { hopeMarked: 3 }]);
    });

    it('keeps a pip tapped before two quick presses when the first one fails', () => {
      open(cost);
      component.setResourceMarked('hope', 3);
      const answers = holdAnswers();
      press('Spend 1 Hope');
      vi.advanceTimersByTime(500);
      press('Spend 1 Hope');

      answers[0].error(new Error('fail'));

      expect(component.markedHope()).toBe(3);
      vi.advanceTimersByTime(800);
      expect(sent).toEqual([{ hopeMarked: 2 }, { hopeMarked: 3 }]);
    });

    it('loads the sheet again when a press gets no answer', () => {
      open(cost);
      answer = () => NEVER;
      press('Spend 1 Hope');

      vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

      expect(component.markedHope()).toBe(4);
      expect(component.saveNotice()).toContain('Your sheet has been reloaded.');
    });

    it('goes on saving when the reload gets no answer either', () => {
      open(cost);
      answer = () => NEVER;
      service.getCharacterSheet.mockReturnValue(NEVER);
      press('Spend 1 Hope');

      vi.advanceTimersByTime(2 * ANSWER_TIMEOUT_MS);
      expect(component.saveNotice()).toContain('Check your connection, then try again.');
      press('Spend 1 Hope');

      expect(sent).toEqual([{ hopeMarked: 3 }, { hopeMarked: 3 }]);
    });

    it('goes back to the saved sheet when a press fails, and says so', () => {
      open([action([spend('HOPE')], { actionType: 'TOGGLE', usesMax: 1 })]);
      answer = () => throwError(() => new Error('fail'));

      press('Spend 1 Hope');
      fixture.detectChanges();

      expect(component.markedHope()).toBe(4);
      expect(root().querySelector('app-change-notice')?.textContent).not.toContain('Hope');
      expect(root().querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('false');
      expect(service.getCharacterSheet).toHaveBeenCalledTimes(2);
      expect(root().querySelector('[role=alert]')?.textContent).toContain('An earlier change may not have saved. Your sheet has been reloaded.');
    });

    it('drops the presses made after the one that failed', () => {
      open(cost);
      const answers = holdAnswers();
      press('Spend 1 Hope');
      vi.advanceTimersByTime(500);
      press('Spend 1 Hope');

      answers[0].error(new Error('fail'));

      expect(sent).toHaveLength(1);
      expect(component.markedHope()).toBe(4);
    });

    it('closes an open question when an earlier press fails', () => {
      open([...cost, action([spend('STRESS', 'any number of Stress')], { id: 42 })]);
      const answers = holdAnswers();
      press('Spend 1 Hope');
      press('Mark Stress…');

      answers[0].error(new Error('fail'));
      fixture.detectChanges();

      expect(root().querySelector('app-press-question')).toBeNull();
    });

    it('keeps the last saved values when the sheet can’t be loaded again either', () => {
      open(cost);
      answer = () => throwError(() => new Error('offline'));
      service.getCharacterSheet.mockReturnValue(throwError(() => new Error('offline')));

      press('Spend 1 Hope');
      fixture.detectChanges();

      expect(component.markedHope()).toBe(4);
      expect(root().querySelector('[role=alert]')?.textContent).toContain('Check your connection, then try again.');
    });

    it('takes the message away with the next press', () => {
      open(cost);
      answer = () => throwError(() => new Error('fail'));
      press('Spend 1 Hope');
      answer = () => NEVER;
      vi.advanceTimersByTime(500);

      press('Spend 1 Hope');

      expect(component.saveNotice()).toBeNull();
    });
  });

  describe('taking a rest', () => {
    const limited = action([spend('HOPE')], { actionType: 'TOGGLE', usesMax: 1, resetCadence: 'ANY_REST', endsOn: 'ANY_REST' });
    const spent = { featureActionStates: [saved({ used: 1, active: true })] };

    /** Takes a short rest without downtime moves. */
    function rest(): void {
      press('Rest');
      root().querySelector<HTMLButtonElement>('.rest-plate')!.click();
      fixture.detectChanges();
      press('Take the rest');
    }

    it('resets a card in the same request as what the rest clears', () => {
      open([limited], { ...spent, transformationEnabled: true, wolfFormActive: true });

      rest();

      expect(sent).toEqual([{
        wolfFormActive: false,
        featureActionStates: [{ cardId: 7, actionId: 41, used: 0, active: false }],
      }]);
      expect(root().querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('false');
      expect(root().querySelector('app-break-summary')?.textContent).toContain('effect ends, can be used again');
    });

    it('saves a rest that changes only a vaulted card', () => {
      open([limited], { ...spent, equippedDomainCardIds: [], vaultDomainCardIds: [7] });

      rest();

      expect(sent).toEqual([{ featureActionStates: [{ cardId: 7, actionId: 41, used: 0, active: false }] }]);
    });

    it('leaves the cards as they were when it fails, so it can be taken again', () => {
      open([limited], spent);
      answer = () => throwError(() => new Error('fail'));
      rest();
      expect(root().querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true');
      expect(root().querySelector('.rest-body__error')).not.toBeNull();
      answer = () => of({});

      press('Take the rest');

      expect(sent[1]).toEqual(sent[0]);
      expect(root().querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('false');
    });

    it('fails with a card press it was waiting for, so the cost of that press isn’t saved', () => {
      open([limited]);
      const answers = holdAnswers();
      press('Spend 1 Hope');
      press('Rest');
      root().querySelector<HTMLButtonElement>('.rest-plate')!.click();
      fixture.detectChanges();
      root().querySelector<HTMLButtonElement>('[aria-label="Add Prepare"]')!.click();
      press('Take the rest');

      answers[0].error(new Error('fail'));
      fixture.detectChanges();

      expect(sent).toHaveLength(1);
      expect(root().querySelector('.rest-body__error')).not.toBeNull();
      expect(component.markedHope()).toBe(4);
      expect(root().querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('false');
      answer = () => of({});

      press('Take the rest');

      expect(sent[1]).toEqual({ hopeMarked: 5 });
    });

    it('says only in its own dialog that it failed', () => {
      open([limited], spent);
      answer = () => throwError(() => new Error('fail'));

      rest();

      expect(root().querySelector('.rest-body__error')).not.toBeNull();
      expect(component.saveNotice()).toBeNull();
    });

    it('says only in its own dialog that it got no answer', () => {
      open([limited], spent);
      answer = () => NEVER;
      rest();

      loseAnswer({ featureActionStates: [] });

      expect(root().querySelector('.rest-body__error')).not.toBeNull();
      expect(component.saveNotice()).toBeNull();
    });

    it('keeps the message about a card change that failed while the dialog was open', () => {
      open([limited], spent);
      const answers = holdAnswers();
      component.onVaultCard(7);
      press('Rest');
      answers[0].error(new Error('fail'));
      answer = () => of({});

      root().querySelector<HTMLButtonElement>('.rest-plate')!.click();
      fixture.detectChanges();
      press('Take the rest');

      expect(component.restApply()).toEqual({ status: 'saved' });
      expect(component.saveNotice()).toContain('An earlier change may not have saved.');
    });

    it('starts again from the saved sheet when it got no answer', () => {
      open([limited], { ...spent, transformationEnabled: true, wolfFormActive: true });
      answer = () => NEVER;
      rest();
      loseAnswer({ featureActionStates: [], wolfFormActive: true });
      answer = () => of({});

      press('Take the rest');

      expect(sent[1]).toEqual({ wolfFormActive: false });
    });
  });

  describe('starting a new session', () => {
    const limited = action([spend('HOPE')], { actionType: 'TOGGLE', usesMax: 1, resetCadence: 'SESSION', endsOn: 'SESSION' });
    const spent = { featureActionStates: [saved({ used: 1, active: true })] };
    const reset = { featureActionStates: [{ cardId: 7, actionId: 41, used: 0, active: false }] };
    const withPrayerDice = {
      strengthModifier: 2,
      classes: [{ id: 1, name: 'Seraph', classFeatures: [{ id: 1, name: 'Prayer Dice', description: 'Invented.' }] }],
      subclassCards: [{ id: 1, name: 'Oath', spellcastingTrait: { trait: 'STRENGTH' } }],
      prayerDice: [{ value: 3, spent: true }],
    } as unknown as Partial<CharacterSheetResponse>;

    const dialog = () => root().querySelector('app-new-session-dialog');

    it('changes nothing until the player agrees', () => {
      open([limited], spent);

      press('New session');
      expect(dialog()?.textContent).toContain('effect ends, can be used again');
      expect(sent).toEqual([]);

      press('Update sheet');

      expect(sent).toEqual([reset]);
      expect(dialog()).toBeNull();
      expect(Array.from(root().querySelectorAll('[role=status]'), ({ textContent }) => textContent)).toContain('Sheet updated.');
      expect(root().querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('false');
    });

    it('resets vaulted cards too', () => {
      open([limited], { ...spent, equippedDomainCardIds: [], vaultDomainCardIds: [7] });

      press('New session');
      press('Update sheet');

      expect(sent).toEqual([reset]);
    });

    it('changes nothing when it is cancelled', () => {
      open([limited], spent);
      press('New session');

      press('Cancel');

      expect(dialog()).toBeNull();
      expect(sent).toEqual([]);
    });

    it('rolls Prayer Dice in the same request', () => {
      open([limited], { ...spent, ...withPrayerDice });

      press('New session');
      press('Update sheet');

      expect(sent).toEqual([{ ...reset, prayerDice: component.prayerDice() }]);
      expect(component.prayerDice().map(({ spent: isSpent }) => isSpent)).toEqual([false, false]);
    });

    it('offers no Prayer Dice to a character who rolls none', () => {
      open([limited], { ...spent, ...withPrayerDice, strengthModifier: 0 });

      press('New session');

      expect(dialog()?.textContent).not.toContain('Prayer Dice');
    });

    it('puts everything back when it fails, so it can be tried again', () => {
      open([limited], { ...spent, ...withPrayerDice });
      answer = () => throwError(() => new Error('fail'));
      press('New session');
      press('Update sheet');

      expect(dialog()?.querySelector('[role=alert]')?.textContent).toContain('That may not have saved.');
      expect(dialog()?.textContent).toContain('effect ends, can be used again');
      expect(component.prayerDice()).toEqual([{ value: 3, spent: true }]);
      expect(component.lastPrayerDiceRoll()).toBeNull();
      vi.advanceTimersByTime(800);
      expect(sent).toHaveLength(1);
      answer = () => of({});

      press('Update sheet');

      expect(sent).toHaveLength(2);
      expect(dialog()).toBeNull();
    });

    it('says only in its own dialog that it failed', () => {
      open([limited], spent);
      answer = () => throwError(() => new Error('fail'));
      press('New session');

      press('Update sheet');

      expect(dialog()?.querySelector('[role=alert]')).not.toBeNull();
      expect(component.saveNotice()).toBeNull();
    });

    it('goes on showing what changes while it is saving', () => {
      open([limited], spent);
      answer = () => NEVER;
      press('New session');

      press('Update sheet');

      expect(dialog()?.textContent).toContain('effect ends, can be used again');
      expect(dialog()?.textContent).toContain('Updating…');
    });

    it('shows what is left to change when it got no answer but was saved', () => {
      open([limited], spent);
      answer = () => NEVER;
      press('New session');
      press('Update sheet');

      loseAnswer({ featureActionStates: [] });

      expect(dialog()?.textContent).toContain('Nothing on your sheet needs to change.');
    });

    it('fails with a card press it was waiting for', () => {
      open([limited]);
      const answers = holdAnswers();
      press('Spend 1 Hope');
      press('New session');
      press('Update sheet');

      answers[0].error(new Error('fail'));
      fixture.detectChanges();

      expect(sent).toHaveLength(1);
      expect(component.markedHope()).toBe(4);
      expect(dialog()?.textContent).toContain('Nothing on your sheet needs to change.');
    });

    it('is not offered on someone else’s sheet', () => {
      open([limited], spent, 2);

      expect(root().querySelector('.new-session-btn')).toBeNull();
    });
  });

  describe('moving a card to the vault', () => {
    const effect = [action([spend('HOPE')], { actionType: 'TOGGLE' })];

    it('switches its effect off in the same request', () => {
      open(effect, { featureActionStates: [saved({ active: true })] });

      component.onVaultCard(7);

      expect(sent).toEqual([{
        equippedDomainCardIds: [],
        vaultDomainCardIds: [7],
        featureActionStates: [{ cardId: 7, actionId: 41, active: false }],
      }]);
    });

    it('sends no state for a card without an effect that is on', () => {
      open(effect);

      component.onVaultCard(7);

      expect(sent).toEqual([{ equippedDomainCardIds: [], vaultDomainCardIds: [7] }]);
    });

    it('puts the card back when it fails', () => {
      open(effect);
      answer = () => throwError(() => new Error('fail'));

      component.onVaultCard(7);

      expect(component.equippedDomainCardEntries()).toHaveLength(1);
      expect(component.saveNotice()).not.toBeNull();
    });
  });
});
