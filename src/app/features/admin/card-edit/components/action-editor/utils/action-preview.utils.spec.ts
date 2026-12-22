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
    [{ condition: { stat: 'HOPE', comparator: 'GT', value: 2 } }, '+1 to Evasion, under a condition'],
  ] as [Partial<StepModifierResponse>, string][])('words the bonus of %o', (modifier, expected) => {
    const { notes, steps } = preview([stat(modifier)], { actionType: 'PASSIVE' });
    expect([notes, steps]).toEqual([[expected], [expected]]);
  });

  it('says when a stat change does nothing on the sheet', () => {
    expect(preview([stat({})]).steps).toEqual(['Not on the sheet: only a switched or always-on effect changes stats']);
    expect(preview([stat({}, 'ALLY')], { actionType: 'PASSIVE' }).steps).toEqual(['Not on the sheet: it isn\'t the player\'s stat']);
  });

  it('shows advantage as a tag, and a one-time choice as one', () => {
    const tag = preview([stat({ target: 'ADVANTAGE' })], { actionType: 'TOGGLE' });
    expect(tag.notes).toEqual(['On/off switch', 'Advantage']);
    expect(tag.steps).toEqual(['Shown as a tag']);

    const choice = preview([stat({})], { actionType: 'ONE_TIME_CHOICE' });
    expect(choice.notes).toEqual(['Asks for the one-time choice']);
    expect(choice.steps).toEqual(['To choose: +1 to Evasion']);
  });
});
