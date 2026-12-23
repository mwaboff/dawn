import { describe, expect, it } from 'vitest';
import { FeatureActionResponse, FeatureActionState } from '../../../../shared/models/feature-action-api.model';
import {
  benefitQuestion,
  benefitsUpdate,
  choiceButtonText,
  chosenBenefitsText,
  chosenBonuses,
  hasOpenChoice,
  withOnlyChoices,
} from './one-time-choice.utils';
import { action, benefit, giftChoice, modify, saved, sheet, source, spend, studyChoice } from './testing/action-fixtures';

const withSaved = (only: FeatureActionResponse, values: Partial<FeatureActionState>) =>
  source(only, { states: [saved(values)] });

const questionFor = (only: FeatureActionResponse, values: Partial<FeatureActionState> = {}) =>
  benefitQuestion(only, withSaved(only, values), sheet());

describe('benefitQuestion', () => {
  it('says how many to pick and what each option gives', () => {
    const { picks, options } = questionFor(giftChoice);

    expect(picks).toBe(2);
    expect(options.map(({ text }) => text)).toEqual([
      '+1 Stress slot',
      '+1 Hit Point slot',
      '+2 to both damage thresholds',
    ]);
  });

  it('says how many Experiences an option raises, and by how much', () => {
    expect(questionFor(studyChoice).options).toEqual([
      { key: 'broad', text: '+2 to two Experiences', experienceCount: 2, experienceBonus: 2 },
      { key: 'deep', text: '+3 to one Experience', experienceCount: 1, experienceBonus: 3 },
    ]);
  });

  it('starts from the saved choice, in the card’s order and without removed options', () => {
    expect(questionFor(giftChoice, { chosenOptions: ['health', 'removed', 'calm'] }).chosen.options)
      .toEqual(['calm', 'health']);
  });

  it('ignores more Experiences than the option raises', () => {
    expect(questionFor(studyChoice, { chosenOptions: ['deep'], experienceIds: [12, 11] }).chosen.experienceIds)
      .toEqual([12]);
  });

  it.each([
    { name: 'sets a stat', modifier: { target: 'EVASION', operation: 'SET' as const, value: 5 } },
    { name: 'multiplies a stat', modifier: { target: 'EVASION', operation: 'MULTIPLY' as const, value: 2 } },
    { name: 'has no set number', modifier: { target: 'EVASION', operation: 'ADD' as const, valueSource: 'PROFICIENCY' as const } },
  ])('does not offer a step that $name', ({ modifier }) => {
    const only = action(
      [benefit('calm', 'STRESS_MAX', 1), modify(modifier, { choiceGroup: 'gift', choiceOption: 'odd' })],
      { actionType: 'ONE_TIME_CHOICE' },
    );
    const { options, chosen } = questionFor(only, { chosenOptions: ['calm', 'odd'] });

    expect(options.map(({ key }) => key)).toEqual(['calm']);
    expect(chosen.options).toEqual(['calm']);
  });

  it('writes several slots in the plural', () => {
    const generous = action([benefit('calm', 'STRESS_MAX', 2)], { actionType: 'ONE_TIME_CHOICE' });

    expect(questionFor(generous).options[0].text).toBe('+2 Stress slots');
  });
});

describe('chosenBenefitsText', () => {
  it('is null while the choice is open', () => {
    expect(chosenBenefitsText(studyChoice, questionFor(studyChoice))).toBeNull();
  });

  it('names the Experiences', () => {
    const question = questionFor(studyChoice, { chosenOptions: ['broad'], experienceIds: [11, 12] });

    expect(chosenBenefitsText(studyChoice, question)).toBe('+2 to Sailor and Night Watch');
  });
});

describe('a choice whose Experience is gone', () => {
  it.each([
    { left: [11], options: ['broad'], text: '+2 to Sailor and one more Experience' },
    { left: [], options: ['broad'], text: '+2 to two Experiences' },
    { left: [], options: ['deep'], text: '+3 to one Experience' },
  ])('asks for another one: $text', ({ left, options, text }) => {
    const values = { chosenOptions: options, experienceIds: left };
    const question = questionFor(studyChoice, values);

    expect(chosenBenefitsText(studyChoice, question)).toBe(text);
    expect(choiceButtonText(studyChoice, question)).toBe('Choose an Experience…');
    expect(hasOpenChoice(withSaved(studyChoice, values))).toBe(true);
    expect(chosenBonuses([withSaved(studyChoice, values)]).filter(({ experienceId }) => experienceId !== undefined))
      .toHaveLength(left.length);
  });
});

describe('chosenBonuses', () => {
  it('gives every bonus of each chosen option', () => {
    const bonuses = chosenBonuses([withSaved(giftChoice, { chosenOptions: ['calm', 'thresholds'] })]);

    expect(bonuses).toEqual([
      { target: 'STRESS_MAX', operation: 'ADD', value: 1, sourceName: 'Lantern Wall' },
      { target: 'MAJOR_DAMAGE_THRESHOLD', operation: 'ADD', value: 2, sourceName: 'Lantern Wall' },
      { target: 'SEVERE_DAMAGE_THRESHOLD', operation: 'ADD', value: 2, sourceName: 'Lantern Wall' },
    ]);
  });

  it('raises each chosen Experience once', () => {
    const bonuses = chosenBonuses([withSaved(studyChoice, { chosenOptions: ['broad'], experienceIds: [11, 12] })]);

    expect(bonuses.map(({ value, experienceId }) => ({ value, experienceId })))
      .toEqual([{ value: 2, experienceId: 11 }, { value: 2, experienceId: 12 }]);
  });

  it('raises no more Experiences than the option allows, whatever is saved', () => {
    const bonuses = chosenBonuses([withSaved(studyChoice, { chosenOptions: ['deep'], experienceIds: [11, 12, 13] })]);

    expect(bonuses).toEqual([
      { target: 'BONUS_EXPERIENCE_MODIFIER', operation: 'ADD', value: 3, sourceName: 'Lantern Wall', experienceId: 11 },
    ]);
  });

  it('gives nothing until something is chosen', () => {
    expect(chosenBonuses([source(giftChoice)])).toEqual([]);
  });
});

describe('hasOpenChoice', () => {
  it('is true until the choice is made', () => {
    expect(hasOpenChoice(source(giftChoice))).toBe(true);
    expect(hasOpenChoice(withSaved(giftChoice, { chosenOptions: ['calm', 'health'] }))).toBe(false);
    expect(hasOpenChoice(source(action([spend('HOPE')])))).toBe(false);
  });
});

it('withOnlyChoices leaves a vaulted card nothing else to press', () => {
  const card = source([giftChoice, action([spend('HOPE')], { id: 42 })]);

  expect(withOnlyChoices(card).actions).toEqual([giftChoice]);
});

it('benefitsUpdate saves the options and the Experiences together', () => {
  expect(benefitsUpdate(studyChoice, source(studyChoice), { options: ['deep'], experienceIds: [12] })).toEqual({
    featureActionStates: [{ cardId: 7, actionId: 41, chosenOptions: ['deep'], experienceIds: [12] }],
  });
});
