import {
  AdminActionStep,
  AdminFeatureAction,
  StepModifierResponse,
} from '../../../../../../shared/models/feature-action-api.model';
import { previewAction } from './action-preview.utils';

const spend: AdminActionStep = { stepType: 'SPEND_RESOURCE', rendersChip: true, resource: 'HOPE', amount: 1, payer: 'SELF' };
const text: AdminActionStep = { stepType: 'NARRATIVE', rendersChip: false, text: 'The wall hums.' };
const stat = (modifier: Partial<StepModifierResponse>, payer: AdminActionStep['payer'] = 'SELF'): AdminActionStep => ({
  stepType: 'MODIFY_STAT', rendersChip: false, payer,
  modifier: { target: 'EVASION', operation: 'ADD', value: 1, ...modifier },
});

function preview(steps: AdminActionStep[], extra: Partial<AdminFeatureAction> = {}, complete = steps.map(() => true)) {
  return previewAction({ actionType: 'ACTIVE', steps, ...extra }, complete);
}

describe('previewAction', () => {
  it('words the buttons as the sheet does', () => {
    const { buttons, steps } = preview([
      spend,
      { stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET', damage: { diceType: 'D8', modifier: 3, damageType: 'MAGIC' } },
      { ...spend, amount: undefined, amountExpression: 'any number' },
    ]);
    expect(buttons.map(button => button.text)).toEqual(['Spend 1 Hope', 'Damage (2d8+3 mag)', 'Spend Hope…']);
    expect(steps).toEqual(['Button: Spend 1 Hope', 'Button: Damage (2d8+3 mag)', 'Button: Spend Hope…']);
  });

  it('marks the options of a choice', () => {
    const option = (choiceOption: string) => ({ ...spend, choiceGroup: 'glow', choiceOption });
    expect(preview([option('low'), option('high')]).buttons.map(button => button.orBefore)).toEqual([false, true]);
  });

  it('says when a step shares the button before it', () => {
    const { steps } = preview([
      { ...spend, resource: 'STRESS', amount: undefined, amountExpression: 'any number of Stress' },
      {
        stepType: 'ROLL', rendersChip: true, roller: 'SELF', rollType: 'FLAT',
        damage: { diceType: 'D6', diceCountExpression: 'equal to the Stress marked' },
      },
    ]);
    expect(steps).toEqual(['Button: Mark Stress…', 'On the button above']);
  });

  it('says why a step has no button', () => {
    expect(preview([text, { ...spend, rendersChip: false }, { ...spend, payer: 'ALLY' }]).steps)
      .toEqual(['No button', 'No button', 'No button: the player doesn\'t do this']);
  });

  it('says when damage counts as extra dice, which a type or a bonus of 0 prevents', () => {
    const damage = (extra: object): AdminActionStep => ({
      stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET', damage: { diceType: 'D6', diceCount: 1, ...extra },
    });
    expect(preview([damage({}), damage({ modifier: 0 }), damage({ damageType: 'MAGIC' })]).steps).toEqual([
      'Button: Damage (1d6), as extra dice for another damage roll. For a roll of its own, choose a damage type or set a bonus of 0.',
      'Button: Damage (1d6)',
      'Button: Damage (1d6 mag)',
    ]);
  });

  it('says so too when the damage shares the button of the cost before it', () => {
    const cost: AdminActionStep = { ...spend, resource: 'TOKEN', amount: undefined, amountExpression: 'any number of tokens' };
    const damage = (extra: object): AdminActionStep => ({
      stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET',
      damage: { diceType: 'D6', diceCountExpression: 'a d6 for each token spent', ...extra },
    });
    expect(preview([cost, damage({})]).steps[1]).toBe(
      'On the button above, as extra dice for another damage roll. For a roll of its own, choose a damage type or set a bonus of 0.',
    );
    expect(preview([cost, damage({ damageType: 'MAGIC' })]).steps[1]).toBe('On the button above');
  });

  it('leaves out a step that is not finished', () => {
    const { buttons, steps } = preview([{ stepType: 'DAMAGE', rendersChip: true, roller: 'SELF' }, spend], {}, [false, true]);
    expect(buttons.map(button => button.text)).toEqual(['Spend 1 Hope']);
    expect(steps).toEqual(['Not finished', 'Button: Spend 1 Hope']);
  });

  it('notes the limit, the switch and the cards it needs', () => {
    expect(preview([spend], {
      actionType: 'TOGGLE', usesMax: 1, resetCadence: 'LONG_REST', synergyGate: { domain: 'Ember', minCount: 3 },
    }).notes).toEqual(['Once per long rest', 'On/off switch', 'Needs 3 Ember cards equipped']);
  });

  it('still shows the buttons while the number of needed cards is missing', () => {
    const { buttons, notes } = preview([spend], { synergyGate: { domain: 'Ember' } as AdminFeatureAction['synergyGate'] });
    expect(buttons.length).toBe(1);
    expect(notes).toEqual(['Needs ? Ember cards equipped']);
  });

  it.each([
    [{}, '+1 to Evasion'],
    [{ value: -2 }, '-2 to Evasion'],
    [{ value: undefined, valueSource: 'HALF_AGILITY' }, 'half of Agility added to Evasion'],
    [{ operation: 'SET', value: 3 }, 'Evasion becomes 3'],
    [{ operation: 'MULTIPLY', value: 2 }, 'Evasion times 2'],
    [{ condition: { stat: 'EQUIPPED_ARMOR', comparator: 'EQ', value: 1 } }, '+1 to Evasion while wearing armor'],
    [{ condition: { stat: 'EQUIPPED_ARMOR', comparator: 'EQ', value: 0 } }, '+1 to Evasion while not wearing armor'],
    [{ condition: { stat: 'EQUIPPED_ARMOR', comparator: 'LT', value: 1 } }, '+1 to Evasion with less than 1 equipped armor'],
    [{ condition: { stat: 'STRESS_UNMARKED', comparator: 'EQ', value: 0 } }, '+1 to Evasion with exactly 0 free Stress'],
    [{ condition: { stat: 'HOPE', comparator: 'GTE', value: 2 } }, '+1 to Evasion with at least 2 Hope'],
  ] as [Partial<StepModifierResponse>, string][])('words the bonus of %o', (modifier, expected) => {
    const { notes, steps } = preview([stat(modifier)], { actionType: 'PASSIVE' });
    expect([notes, steps]).toEqual([[expected], [expected]]);
  });

  it('says when a stat change does nothing on the sheet', () => {
    expect(preview([stat({})]).steps).toEqual(['Not on the sheet: only a switched or always-on effect changes stats']);
    expect(preview([stat({}, 'ALLY')], { actionType: 'PASSIVE' }).steps).toEqual(['Not on the sheet: it isn\'t the player\'s stat']);
  });

  it('shows advantage as a tag', () => {
    const { notes, steps } = preview([stat({ target: 'ADVANTAGE' })], { actionType: 'TOGGLE' });
    expect(notes).toEqual(['On/off switch', 'Advantage']);
    expect(steps).toEqual(['Shown as a tag']);
  });

  describe('of a one-time choice', () => {
    const benefit = (choiceOption: string | undefined, modifier: Partial<StepModifierResponse>): AdminActionStep =>
      ({ ...stat(modifier), choiceGroup: 'oils', choiceOption, choicePicks: 2 });
    const choice = (...steps: AdminActionStep[]) => preview(steps, { actionType: 'ONE_TIME_CHOICE' });

    it('is one button, and each step says what the sheet offers for it', () => {
      const { buttons, notes, steps } = choice(
        benefit('clear', { target: 'STRESS_MAX' }),
        benefit('thick', { target: 'MAJOR_DAMAGE_THRESHOLD', value: 2 }),
        benefit('thick', { target: 'SEVERE_DAMAGE_THRESHOLD', value: 2 }),
      );
      expect(buttons).toEqual([{ text: 'Choose 2 benefits…', orBefore: false }]);
      expect(notes).toEqual([]);
      expect(steps).toEqual([
        'To choose: +1 Stress slot',
        'To choose: +2 to both damage thresholds',
        'To choose: +2 to both damage thresholds',
      ]);
    });

    it('says why the sheet does not offer a step', () => {
      expect(choice(
        benefit(undefined, {}),
        benefit('clear', { value: undefined, valueSource: 'PROFICIENCY' }),
        text,
      ).steps).toEqual([
        'Not offered: under "Choice between steps", name the option it belongs to',
        'Not offered: a one-time choice needs a set number',
        'No button',
      ]);
    });
  });
});
