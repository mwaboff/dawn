import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { FeatureActionResponse } from '../../../../shared/models/feature-action-api.model';
import { ActionPress, ActionSheet, PressChoice } from '../../models/card-action.model';
import { actionGroups } from '../../utils/actions/action-buttons.utils';
import { action, roll, sheet, source, spend } from '../../utils/actions/testing/action-fixtures';
import { PressQuestion } from './press-question';

describe('PressQuestion', () => {
  let fixture: ComponentFixture<PressQuestion>;
  let answers: PressChoice[];
  let cancels: number;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [PressQuestion] });
    answers = [];
    cancels = 0;
  });

  function ask(only: FeatureActionResponse, stats: Partial<ActionSheet> = {}, choice: PressChoice = {}): void {
    const from = source(only);
    const press: ActionPress = { source: from, button: actionGroups(from, sheet(stats))[0].buttons[0], choice };
    fixture = TestBed.createComponent(PressQuestion);
    fixture.componentRef.setInput('press', press);
    fixture.componentInstance.answered.subscribe(answered => answers.push(answered.choice));
    fixture.componentInstance.cancelled.subscribe(() => cancels++);
    fixture.detectChanges();
  }

  const text = () => fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  const button = (label: string) => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'))
    .find(({ textContent }) => textContent?.trim() === label)!;

  it('asks how many, in the words of the card', () => {
    ask(action([spend('HOPE', 'any number of Hope')]), {}, { advantage: 'advantage' });
    expect(text()).toContain('any number of Hope');

    button('Spend 1 Hope').click();

    expect(answers).toEqual([{ advantage: 'advantage', amount: 1 }]);
  });

  it('asks which weapon to attack with', () => {
    ask(action([roll('ATTACK')]), {
      attackTraits: [{ label: 'Oak Club (Strength)', trait: 'STRENGTH' }, { label: 'Sling (Agility)', trait: 'AGILITY' }],
    });

    button('Sling (Agility)').click();

    expect(answers).toEqual([{ trait: 'AGILITY' }]);
  });

  it('asks before marking a Hit Point in place of Stress', () => {
    ask(action([spend('STRESS')]), { stressMarked: 6 });
    expect(text()).toContain('Not enough free Stress');
    expect(text()).toContain('The rules don’t normally allow this. Ask your Game Master before marking a Hit Point instead.');

    button('Mark 1 Hit Point').click();

    expect(answers).toEqual([{ hitPointAllowed: true }]);
  });

  it.each([
    { name: 'the amount', steps: [spend('HOPE', 'any number of Hope')], stats: {} },
    { name: 'the weapon', steps: [roll('ATTACK')], stats: { attackTraits: [{ label: 'Strength', trait: 'STRENGTH' as const }, { label: 'Finesse', trait: 'FINESSE' as const }] } },
    { name: 'the Hit Point', steps: [spend('STRESS')], stats: { stressMarked: 6 } },
  ])('can be cancelled when it asks for $name', ({ steps, stats }) => {
    ask(action(steps), stats);

    button('Cancel').click();

    expect(cancels).toBe(1);
    expect(answers).toEqual([]);
  });

  it('ignores the second half of a double press on the card', () => {
    ask(action([spend('STRESS')]), { stressMarked: 6 });

    button('Mark 1 Hit Point').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));

    expect(answers).toEqual([]);
  });

  it('does not take a held Enter as the answer', () => {
    ask(action([spend('STRESS')]), { stressMarked: 6 });
    const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });

    button('Mark 1 Hit Point').dispatchEvent(held);

    expect(held.defaultPrevented).toBe(true);
  });
});
