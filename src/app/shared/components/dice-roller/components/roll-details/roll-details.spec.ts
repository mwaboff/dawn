import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DieResult, RollResult } from '../../../../models/dice-roller.model';
import { RollDetails } from './roll-details';

const FIVE_D20: DieResult[] = [4, 11, 18, 7, 2].map(value => ({ type: 'd20', value }));

describe('RollDetails', () => {
  let fixture: ComponentFixture<RollDetails>;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [RollDetails] });
    fixture = TestBed.createComponent(RollDetails);
    element = fixture.nativeElement;
  });

  function show(overrides: Partial<RollResult>, rolling = false): void {
    fixture.componentRef.setInput('result', {
      id: 'test-1',
      timestamp: 0,
      diceResults: [],
      duality: null,
      modifiers: [],
      modifierTotal: 0,
      advantage: null,
      total: 0,
      ...overrides,
    } satisfies RollResult);
    fixture.componentRef.setInput('rolling', rolling);
    fixture.detectChanges();
  }

  const note = () => element.querySelector('.note')?.textContent?.trim();
  const faces = () => Array.from(element.querySelectorAll('.die'), die => die.textContent?.trim());

  it('shows every die', () => {
    show({ diceResults: [{ type: 'd6', value: 3 }, { type: 'd8', value: 7 }] });

    expect(faces()).toEqual(['3', '7']);
  });

  it('reads the dice out by size', () => {
    show({
      diceResults: [{ type: 'd6', value: 4 }, { type: 'd6', value: 2 }, { type: 'd8', value: 7 }],
    });

    expect(element.querySelector('.sr-only')?.textContent).toBe('d6: 4, 2; d8: 7');
  });

  it('shows the Hope and the Fear die by name, before the others', () => {
    show({ duality: { hope: 9, fear: 4, outcome: 'hope' }, diceResults: [{ type: 'd6', value: 2 }], total: 15 });

    expect(faces()).toEqual(['9', '4', '2']);
    expect(Array.from(element.querySelectorAll('.named'), named => named.textContent?.trim())).toEqual(['9Hope', '4Fear']);
    expect(element.querySelector('.is-hope text')?.textContent).toBe('9');
    expect(element.querySelector('.is-fear text')?.textContent).toBe('4');
  });

  it('reads the Hope and the Fear die out by name', () => {
    show({ duality: { hope: 9, fear: 4, outcome: 'hope' }, diceResults: [{ type: 'd6', value: 2 }], total: 15 });

    expect(element.querySelector('.sr-only')?.textContent).toBe('Hope: 9; Fear: 4; d6: 2');
  });

  it.each([[3, '+3'], [-2, '−2']])('shows a modifier of %i next to the dice', (modifierTotal, text) => {
    show({ diceResults: [{ type: 'd6', value: 4 }], modifierTotal });

    expect(element.querySelector('.modifier')?.textContent).toBe(text);
  });

  it('shows no modifier when there is none', () => {
    show({ diceResults: [{ type: 'd6', value: 4 }] });

    expect(element.querySelector('.modifier')).toBeNull();
  });

  it('shows every die and marks only the highest', () => {
    show({ takeHighest: true, diceResults: FIVE_D20, total: 18 });

    const marked = Array.from(element.querySelectorAll('.die'), die => die.classList.contains('die--counted'));
    expect(faces()).toEqual(['4', '11', '18', '7', '2']);
    expect(marked).toEqual([false, false, true, false, false]);
  });

  it('marks the lowest die, and says so in words, when that one counts', () => {
    show({ takeLowest: true, diceResults: FIVE_D20, total: 2 });

    expect(Array.from(element.querySelectorAll('.die'), die => die.classList.contains('die--counted'))).toEqual([false, false, false, false, true]);
    expect(note()).toBe('lowest of 5d20');
  });

  it('says in words that the highest die counts', () => {
    show({ takeHighest: true, diceResults: FIVE_D20, total: 18 });

    expect(note()).toBe('highest of 5d20');
  });

  it('marks no die when the dice are added up', () => {
    show({ diceResults: FIVE_D20, total: 42 });

    expect(element.querySelector('.die--counted')).toBeNull();
  });

  it('keeps the dice blank and unmarked while they roll', () => {
    show({ takeHighest: true, diceResults: FIVE_D20, duality: { hope: 9, fear: 4, outcome: 'hope' }, total: 18 }, true);

    expect(faces()).toEqual(['', '', '', '', '', '', '']);
    expect(element.querySelector('.die--counted')).toBeNull();
    expect(element.querySelector('.sr-only')).toBeNull();
  });

  it.each([['PHYSICAL', 'physical damage'], ['MAGIC', 'magic damage']] as const)(
    'names %s damage',
    (damageType, text) => {
      show({ damageType });

      expect(note()).toBe(text);
    },
  );

  it('marks a reaction roll', () => {
    show({ reaction: true });

    expect(note()).toBe('reaction roll');
  });
});
