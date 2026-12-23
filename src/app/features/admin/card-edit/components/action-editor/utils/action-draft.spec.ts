import { AdminActionStep, AdminFeatureAction } from '../../../../../../shared/models/feature-action-api.model';
import { getAllFields } from '../../../../../../shared/components/entity-form/entity-form.utils';
import { ActionDraft, StepDraft, movedRow } from './action-draft';
import { SchemaForm } from './schema-form';

/** Sets a field the way an admin would, by its name in the schema. */
function fill(form: SchemaForm, values: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(values)) {
    form.control(getAllFields(form.schema).find(field => field.name === name)!).setValue(value);
  }
}

const shown = (form: SchemaForm) => form.sections().flatMap(({ fields }) => fields.map(({ name }) => name));

const spend: AdminActionStep = {
  stepType: 'SPEND_RESOURCE', rendersChip: true, resource: 'HOPE', amount: 2, payer: 'SELF',
  repeatable: false, isTemporary: false,
};

const LANTERN: AdminFeatureAction = {
  id: 41,
  actionType: 'TOGGLE',
  label: 'Lantern',
  usesMax: 1,
  resetCadence: 'LONG_REST',
  endsOn: 'ANY_REST',
  vaultOnUse: false,
  requiresGm: true,
  trigger: 'When it gets dark',
  notes: 'Bright.',
  synergyGate: { domain: 'Ember', minCount: 3 },
  steps: [
    spend,
    {
      stepType: 'MODIFY_STAT', rendersChip: false, payer: 'SELF', repeatable: false, isTemporary: false,
      modifier: {
        target: 'EVASION', operation: 'ADD', valueSource: 'HALF_AGILITY',
        condition: { stat: 'STRESS_UNMARKED', comparator: 'EQ', value: 0 },
      },
    },
    {
      stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET', repeatable: false, isTemporary: false,
      damage: { diceType: 'D8', diceCountExpression: 'equal to the Hope spent', modifier: 3, damageType: 'MAGIC' },
      choiceGroup: 'flares', choiceOption: 'burst', choicePicks: 1, choiceAllowRepeats: false,
    },
  ],
};

describe('ActionDraft', () => {
  const draft = (action = LANTERN) => new ActionDraft(action, ['Ember', 'Tide']);

  it('sends back an action it did not change exactly as it came', () => {
    expect(draft().request()).toEqual(LANTERN);
    expect(draft().validate()).toBe(true);
  });

  it('sends back what it has no field for', () => {
    const action = { ...LANTERN, future: 'kept', steps: [{ ...spend, id: 90, other: 1 }] };
    expect(draft(action as AdminFeatureAction).request()).toEqual({
      ...LANTERN, future: 'kept', steps: [{ ...spend, other: 1 }],
    });
  });

  it('sends back tokens that end with the session, and a one-time choice, as they came', () => {
    const wick: AdminFeatureAction = {
      id: 42, actionType: 'ACTIVE', endsOn: 'SESSION', vaultOnUse: false, requiresGm: false,
      steps: [{ ...spend, stepType: 'GAIN_RESOURCE', resource: 'TOKEN' }],
    };
    const option = (target: string, choiceOption: string): AdminActionStep => ({
      stepType: 'MODIFY_STAT', rendersChip: false, payer: 'SELF', repeatable: false, isTemporary: false,
      modifier: { target, operation: 'ADD', value: 1 },
      choiceGroup: 'oils', choiceOption, choicePicks: 2, choiceAllowRepeats: false,
    });
    const oils: AdminFeatureAction = {
      id: 43, actionType: 'ONE_TIME_CHOICE', usesMax: 1, resetCadence: 'PERMANENT', vaultOnUse: true, requiresGm: false,
      steps: [option('STRESS_MAX', 'clear'), option('HIT_POINT_MAX', 'thick')],
    };
    expect(draft(wick).request()).toEqual(wick);
    expect(draft(oils).request()).toEqual(oils);
    expect([draft(wick).validate(), draft(oils).validate()]).toEqual([true, true]);
  });

  it('leaves out the limit and all that goes with it when there is none', () => {
    const action = draft();
    fill(action.fields, { limit: 'NONE', gateDomain: '' });

    const { usesMax, resetCadence, synergyGate } = action.request();
    expect([usesMax, resetCadence, synergyGate]).toEqual([undefined, undefined, undefined]);
    expect(shown(action.fields)).not.toContain('resetCadence');
  });

  it('asks an always-on effect for neither a limit nor an end', () => {
    const action = draft();
    fill(action.fields, { actionType: 'PASSIVE' });
    expect(shown(action.fields)).toEqual(['actionType', 'label', 'gateDomain', 'gateCount', 'vaultOnUse', 'requiresGm', 'trigger', 'expiresOn', 'notes']);
    expect(action.request().usesMax).toBeUndefined();
  });

  it('keeps a domain that is no longer in the list', () => {
    const action = new ActionDraft(LANTERN, ['Tide']);
    expect(action.request().synergyGate).toEqual({ domain: 'Ember', minCount: 3 });
  });

  it('needs at least one step that is not removed', () => {
    const action = draft({ actionType: 'ACTIVE', steps: [spend] });
    action.steps()[0].removed.set(true);

    expect(action.validate()).toBe(false);
    expect(action.problem()).toBe('Add at least one step.');
    expect(action.open()).toBe(true);
    expect(action.request().steps).toEqual([]);

    action.steps()[0].removed.set(false);
    expect(action.validate()).toBe(true);
    expect(action.problem()).toBe('');
  });

  it('opens the step that is not finished', () => {
    const action = draft();
    const step = action.addStep();
    step.open.set(false);

    expect(action.validate()).toBe(false);
    expect(step.open()).toBe(true);
    expect(step.kindControl.touched).toBe(true);
  });
});

describe('StepDraft', () => {
  it('shows only the fields of the chosen kind', () => {
    const step = new StepDraft();
    expect(step.fields()).toBeNull();

    step.kindControl.setValue('SPEND_RESOURCE');
    expect(shown(step.fields()!)).toContain('resource');
    expect(shown(step.fields()!)).not.toContain('rollType');

    step.kindControl.setValue('ROLL');
    expect(shown(step.fields()!)).toContain('rollType');
    expect(shown(step.fields()!)).not.toContain('resource');
  });

  it('asks for dice only when the roll is nothing but dice', () => {
    const step = new StepDraft();
    step.kindControl.setValue('ROLL');
    expect(shown(step.fields()!)).toContain('difficulty');
    expect(shown(step.fields()!)).not.toContain('diceType');

    fill(step.fields()!, { rollType: 'FLAT' });
    expect(shown(step.fields()!)).toContain('diceType');
    expect(shown(step.fields()!)).not.toContain('difficulty');
  });

  it('loses nothing when the kind is changed and changed back', () => {
    const step = new StepDraft(spend);
    fill(step.fields()!, { amount: 5 });

    step.kindControl.setValue('NARRATIVE');
    expect(step.request()).toMatchObject({ stepType: 'NARRATIVE', rendersChip: false });
    expect(step.request().amount).toBeUndefined();

    step.kindControl.setValue('SPEND_RESOURCE');
    expect(step.request()).toEqual({ ...spend, amount: 5 });
  });

  it('takes what fits from the old kind to a new one, but not who does it', () => {
    const step = new StepDraft({
      stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET', damage: { diceType: 'D6' }, text: 'It burns.',
    });
    step.kindControl.setValue('CLEAR_RESOURCE');
    expect(step.request()).toMatchObject({ payer: 'SELF', text: 'It burns.', rendersChip: true });
    expect(step.request().damage).toBeUndefined();
  });

  it('asks for a number or for words, never both', () => {
    const step = new StepDraft(spend);
    fill(step.fields()!, { amountKind: 'WORDS', amountExpression: 'any number' });
    expect(step.request().amount).toBeUndefined();
    expect(step.request().amountExpression).toBe('any number');

    fill(step.fields()!, { amountKind: 'NUMBER' });
    expect(step.request()).toEqual(spend);
  });

  it('counts the dice by Proficiency when no number is given', () => {
    const step = new StepDraft({
      stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET', damage: { diceType: 'D6', diceCount: 2 },
    });
    fill(step.fields()!, { diceCountKind: 'PROFICIENCY' });
    expect(step.request().damage).toEqual({ diceType: 'D6' });
  });

  it('keeps a bonus of 0', () => {
    const dice = { diceType: 'D6', diceCount: 2, modifier: 0 } as const;
    const step = new StepDraft({ stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET', damage: dice });
    expect(step.request().damage).toEqual(dice);
    expect(step.validate()).toBe(true);
    expect(shown(step.fields()!)).toContain('bonus');
  });

  it('shows a condition as words and sends its code', () => {
    const step = new StepDraft({ stepType: 'APPLY_CONDITION', rendersChip: true, payer: 'SELF', conditionApplied: 'ON_FIRE' });
    const field = getAllFields(step.fields()!.schema).find(({ name }) => name === 'conditionApplied')!;
    expect(step.fields()!.control(field).value).toBe('On Fire');
    expect(step.request()).toMatchObject({ conditionApplied: 'ON_FIRE', rendersChip: true });

    fill(step.fields()!, { conditionApplied: 'knee  deep' });
    expect(step.request().conditionApplied).toBe('KNEE_DEEP');
  });

  it('keeps a resource the list does not offer', () => {
    const step = new StepDraft({ ...spend, stepType: 'GAIN_RESOURCE', resource: 'MOON_DUST' });
    const field = getAllFields(step.fields()!.schema).find(({ name }) => name === 'resource');
    expect(field).toMatchObject({ options: expect.arrayContaining([{ value: 'MOON_DUST', label: 'Moon Dust' }]) });
    expect(step.request().resource).toBe('MOON_DUST');
  });
});

describe('movedRow', () => {
  it('moves a row past its neighbor, skipping removed rows', () => {
    const [a, b, c] = [new StepDraft(spend), new StepDraft(spend), new StepDraft(spend)];
    b.removed.set(true);

    expect(movedRow([a, b, c], a, 1)).toEqual([b, c, a]);
    expect(movedRow([a, b, c], c, -1)).toEqual([c, a, b]);
  });
});
