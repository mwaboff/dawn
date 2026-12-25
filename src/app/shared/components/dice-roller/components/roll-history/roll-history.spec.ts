import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DieResult, RollResult } from '../../../../models/dice-roller.model';
import { RollHistory } from './roll-history';

const TWO_D20: DieResult[] = [{ type: 'd20', value: 4 }, { type: 'd20', value: 17 }];

function makeRoll(overrides: Partial<RollResult> = {}): RollResult {
  return {
    id: 'roll-1',
    timestamp: 0,
    diceResults: [],
    duality: null,
    modifiers: [],
    modifierTotal: 0,
    advantage: null,
    total: 9,
    ...overrides,
  };
}

describe('RollHistory', () => {
  let fixture: ComponentFixture<RollHistory>;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [RollHistory] });
    fixture = TestBed.createComponent(RollHistory);
    element = fixture.nativeElement;
  });

  function show(rolls: RollResult[], spinningTotal: number | null = null): void {
    fixture.componentRef.setInput('rolls', rolls);
    fixture.componentRef.setInput('spinningTotal', spinningTotal);
    fixture.detectChanges();
  }

  const all = (selector: string) =>
    Array.from(element.querySelectorAll(selector), match => match.textContent?.replace(/\s+/g, ' ').trim());

  it('says that there is nothing yet', () => {
    show([]);

    expect(all('li')).toEqual(['No rolls recorded']);
  });

  it('lists every roll', () => {
    show([
      makeRoll({ id: 'r1', total: 7, diceResults: [{ type: 'd6', value: 7 }] }),
      makeRoll({ id: 'r2', total: 4, diceResults: [{ type: 'd4', value: 4 }] }),
    ]);

    expect(all('.roll__dice')).toEqual(['d6:7 = 7', 'd4:4 = 4']);
  });

  it('asks to be cleared', () => {
    let asked = 0;
    fixture.componentInstance.cleared.subscribe(() => asked++);
    show([makeRoll()]);

    element.querySelector('button')!.click();

    expect(asked).toBe(1);
  });

  it('names the Hope and the Fear die, which are marks to the eye', () => {
    show([makeRoll({ total: 18, diceResults: [{ type: 'd6', value: 4 }], duality: { hope: 9, fear: 5, outcome: 'hope' } })]);

    expect(all('.roll__dice')).toEqual(['d6:4 + Hope 9 / Fear 5 = 18']);
    expect(element.querySelectorAll('.mark--hope, .mark--fear')).toHaveLength(2);
  });

  it.each([['hope', 'Hope'], ['fear', 'Fear'], ['crit', 'CRIT!']] as const)('labels a %s outcome', (outcome, label) => {
    show([makeRoll({ duality: { hope: 6, fear: 6, outcome } })]);

    expect(all('.outcome')).toEqual([label]);
  });

  it('has no outcome for a reaction', () => {
    show([makeRoll({ reaction: true, duality: { hope: 9, fear: 5, outcome: null } })]);

    expect(all('.outcome')).toEqual([]);
  });

  it('shows the spinning number, and no outcome, for the latest roll only', () => {
    const duality = { hope: 9, fear: 5, outcome: 'hope' as const };
    show([makeRoll({ id: 'r1', total: 14, duality }), makeRoll({ id: 'r2', total: 14, duality })], 21);

    expect(all('strong')).toEqual(['21', '14']);
    expect(all('.outcome')).toEqual(['Hope']);
  });

  it.each([['takeHighest', 'highest', 17], ['takeLowest', 'lowest', 4]] as const)(
    'writes a roll with %s without an equals sign',
    (option, word, total) => {
      show([makeRoll({ total, [option]: true, diceResults: TWO_D20 })]);

      expect(all('.roll__dice')).toEqual([`d20:4, d20:17, ${word} ${total}`]);
    },
  );

  it('shows the label of a roll that has one', () => {
    show([makeRoll({ id: 'r1', label: 'Agility Roll' }), makeRoll({ id: 'r2' })]);

    expect(all('.roll__label')).toEqual(['Agility Roll']);
  });

  it('shows every modifier but those of zero', () => {
    show([makeRoll({
      modifiers: [{ label: 'Agility', value: 2 }, { label: 'Bonus', value: -1 }, { label: 'Nothing', value: 0 }],
    })]);

    expect(all('.fact')).toEqual(['Agility +2', 'Bonus −1']);
  });

  it('shows the damage type and that it was a reaction', () => {
    show([makeRoll({ damageType: 'PHYSICAL', reaction: true })]);

    expect(all('.fact')).toEqual(['physical damage', 'reaction']);
  });

  it.each([['advantage', 'A', 'Advantage'], ['disadvantage', 'D', 'Disadvantage']] as const)(
    'marks %s with a letter, and names it',
    (advantage, letter, name) => {
      show([makeRoll({ advantage })]);

      expect(all('.advantage')).toEqual([letter]);
      expect(element.querySelector('.advantage')?.getAttribute('aria-label')).toBe(name);
    },
  );

  it('has no such mark for a normal roll', () => {
    show([makeRoll()]);

    expect(element.querySelector('.advantage')).toBeNull();
  });
});
