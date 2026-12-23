import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { FeatureActionResponse, FeatureActionState } from '../../../../shared/models/feature-action-api.model';
import { ChosenBenefits } from '../../models/card-action.model';
import { benefitQuestion } from '../../utils/actions/one-time-choice.utils';
import { giftChoice, saved, sheet, source, studyChoice } from '../../utils/actions/testing/action-fixtures';
import { BenefitPicker } from './benefit-picker';

describe('BenefitPicker', () => {
  let fixture: ComponentFixture<BenefitPicker>;
  let chosen: ChosenBenefits[];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [BenefitPicker] });
    chosen = [];
  });

  function ask(only: FeatureActionResponse, values: Partial<FeatureActionState> = {}): void {
    const card = source(only, { states: [saved(values)] });
    fixture = TestBed.createComponent(BenefitPicker);
    fixture.componentRef.setInput('cardName', card.name);
    fixture.componentRef.setInput('wording', card.description);
    fixture.componentRef.setInput('question', benefitQuestion(only, card, sheet()));
    fixture.componentInstance.chosen.subscribe(benefits => chosen.push(benefits));
    fixture.detectChanges();
  }

  const root = () => fixture.nativeElement as HTMLElement;
  const submit = () => root().querySelector<HTMLButtonElement>('.dialog-btn--submit')!;
  const row = (text: string) =>
    Array.from(root().querySelectorAll('label')).find(label => label.textContent?.includes(text))!;

  function pick(text: string): void {
    row(text).querySelector('input')!.click();
    fixture.detectChanges();
  }

  it('starts on the first option, or on the one already picked', () => {
    ask(studyChoice);
    expect(document.activeElement).toBe(row('+2 to two Experiences').querySelector('input'));

    ask(studyChoice, { chosenOptions: ['deep'], experienceIds: [11] });
    expect(document.activeElement).toBe(row('+3 to one Experience').querySelector('input'));
  });

  it('shows the card’s own words', () => {
    ask(giftChoice);

    expect(root().textContent).toContain('Raise a wall of light.');
  });

  it('saves only when enough is chosen, and says how many are missing', () => {
    ask(giftChoice);
    pick('+1 Stress slot');
    expect(submit().textContent).toBe('Choose 1 more');
    expect(submit().getAttribute('aria-disabled')).toBe('true');
    submit().click();
    expect(chosen).toEqual([]);

    pick('+1 Hit Point slot');
    submit().click();

    expect(chosen).toEqual([{ options: ['calm', 'health'], experienceIds: [] }]);
  });

  it('asks for the Experiences and shows what each becomes', () => {
    ask(studyChoice);
    expect(root().textContent).not.toContain('Sailor');

    pick('+3 to one Experience');
    expect(submit().textContent).toBe('Choose 1 more');
    pick('Sailor');
    expect(row('Sailor').textContent).toContain('+2 → +5');
    submit().click();

    expect(chosen).toEqual([{ options: ['deep'], experienceIds: [11] }]);
  });

  it('asks for another Experience when a chosen one is gone', () => {
    ask(studyChoice, { chosenOptions: ['broad'], experienceIds: [11] });
    expect(submit().textContent).toBe('Choose 1 more');

    pick('Night Watch');
    submit().click();

    expect(chosen).toEqual([{ options: ['broad'], experienceIds: [11, 12] }]);
  });

  it('can still be saved when too many Experiences were', () => {
    ask(studyChoice, { chosenOptions: ['deep'], experienceIds: [11, 12] });

    submit().click();

    expect(chosen).toEqual([{ options: ['deep'], experienceIds: [11] }]);
  });

  it('opens with the saved choice, and asks for the Experiences again when the option changes', () => {
    ask(studyChoice, { chosenOptions: ['broad'], experienceIds: [11, 12] });
    expect(submit().textContent).toBe('Save choice');

    pick('+3 to one Experience');

    expect(root().querySelectorAll('input:checked')).toHaveLength(1);
    expect(submit().textContent).toBe('Choose 1 more');
  });
});
