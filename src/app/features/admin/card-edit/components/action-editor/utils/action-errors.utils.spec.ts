import { AdminFeatureAction } from '../../../../../../shared/models/feature-action-api.model';
import { getAllFields } from '../../../../../../shared/components/entity-form/entity-form.utils';
import { ActionDraft } from './action-draft';
import { placeErrors } from './action-errors.utils';
import { SchemaForm } from './schema-form';

const LANTERN: AdminFeatureAction = {
  actionType: 'TOGGLE',
  usesMax: 1,
  resetCadence: 'LONG_REST',
  steps: [
    { stepType: 'SPEND_RESOURCE', rendersChip: true, resource: 'HOPE', amount: 1, payer: 'SELF' },
    { stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET', damage: { diceType: 'D6', diceCount: 1, modifier: 2 } },
    { stepType: 'MODIFY_STAT', rendersChip: false, payer: 'SELF', modifier: { target: 'EVASION', operation: 'ADD', value: 1 } },
    { stepType: 'CRAFT', rendersChip: false, materials: [{ text: 'lamp oil', amount: 1 }] },
  ],
};

/** The label of every field that shows an error, with the error. */
function marked(form: SchemaForm): string[] {
  return form.sections().flatMap(({ fields }) => fields)
    .filter(field => form.control(field).errors?.['backend'])
    .map(field => `${field.label}: ${form.control(field).errors!['backend']}`);
}

describe('placeErrors', () => {
  const action = (changes: Partial<AdminFeatureAction> = {}) => new ActionDraft({ ...LANTERN, ...changes }, ['Ember']);

  it.each([
    ['usesMaxExclusive', 'Number of uses: Give the limit as a number or in words, not both.'],
    ['resetCadenceCapped', 'Uses come back: A limit needs both a number of uses and when they come back.'],
    ['consumesUseOnCapped', 'What spends a use: Only an action with a limit can have this.'],
    ['endsOnAllowed', 'Effect and tokens end on: Only a rest, a long rest or a new session can end it.'],
    ['label', 'Heading above the buttons (optional): label must be at most 100 characters'],
    ['synergyGate.domain', 'Needs equipped cards from: This domain no longer exists.'],
    ['actionType', 'Kind of action: Fill this in.'],
  ])('shows %s beside its field', (path, expected) => {
    const messages: Record<string, string> = {
      label: 'label must be at most 100 characters',
      actionType: 'actionType is required',
      'synergyGate.domain': 'synergyGate.domain \'Fog\' is not a known domain',
    };
    const draft = action();
    expect(placeErrors({ [`actions[0].${path}`]: messages[path] ?? 'server wording' }, [draft])).toEqual([]);
    expect(marked(draft.fields)).toEqual([expected]);
    expect(draft.open()).toBe(true);
  });

  it('shows an error about a limit beside "How often" when there is no limit', () => {
    const draft = action({ usesMax: undefined, resetCadence: undefined });
    placeErrors({ 'actions[0].resetCadenceCapped': 'server wording' }, [draft]);
    expect(marked(draft.fields)[0]).toContain('How often: ');
  });

  it.each([
    [0, 'amountExclusive', 'Number: Give the amount as a number or in words, not both.'],
    [0, 'rangeAllowed', 'Range: This range can\'t be used here.'],
    [0, 'amount', 'Number: This value can\'t be used.'],
    [1, 'damage.diceCountExclusive', 'Number of dice: Give the number of dice as a number or in words, not both.'],
    [1, 'damage.modifierExclusive', 'Bonus: Give the bonus as a number or in words, not both.'],
    [2, 'modifier.valueExclusive', 'Number (a minus takes away): Choose one: a set number, or a number from the character.'],
    [2, 'modifier', 'Stat: This value can\'t be used.'],
  ])('shows an error of step %i, %s, beside its field', (step, path, expected) => {
    const draft = action();
    const errors = { [`actions[0].steps[${step}].${path}`]: 'missing or not a valid value' };
    expect(placeErrors(errors, [draft])).toEqual([]);
    expect(marked(draft.steps()[step].fields()!)).toEqual([expected]);
    expect([draft.open(), draft.steps()[step].open()]).toEqual([true, true]);
  });

  it('opens the closed section the field is in', () => {
    const draft = action();
    const fields = draft.steps()[0].fields()!;
    expect(fields.openSections().size).toBe(0);
    placeErrors({ 'actions[0].steps[0].payer': 'payer is required on a SPEND_RESOURCE step' }, [draft]);
    expect([...fields.openSections()]).toEqual(['More details']);
  });

  it('shows errors about the kind of a step, its materials and a missing step', () => {
    const draft = action();
    expect(placeErrors({
      'actions[0].steps[0].stepType': 'stepType is required',
      'actions[0].steps[3].materials[0].amount': 'material.amount must be at least 1',
      'actions[0].steps[3].materials': 'materials is required on a CRAFT step',
      'actions[0].steps': 'an action needs at least one step',
    }, [draft])).toEqual([]);

    expect(draft.steps()[0].kindControl.errors).toEqual({ backend: 'Fill this in.' });
    expect(marked(draft.steps()[3].materials()[0])).toEqual(['How many: material.amount must be at least 1']);
    expect(draft.steps()[3].problem()).toBe('Fill this in.');
    expect(draft.problem()).toBe('Add at least one step.');
  });

  it('counts from the actions and steps that were sent, not the removed ones', () => {
    const draft = action();
    draft.steps()[0].removed.set(true);
    placeErrors({ 'actions[0].steps[0].damage.diceType': 'damage.diceType is required' }, [draft]);
    expect(marked(draft.steps()[1].fields()!)).toEqual(['Kind of dice: Fill this in.']);
  });

  it('returns what it cannot place, saying where it is', () => {
    expect(placeErrors({
      body: 'missing or not a valid value',
      'actions[0].steps[0].rollType': 'odd',
      'actions[0].someday': 'new',
      'actions[4].label': 'nowhere',
    }, [action()])).toEqual(['missing or not a valid value', 'Action 1, step 1: odd', 'Action 1: new', 'nowhere']);
  });

  it('forgets a server error once the field changes or is checked again', () => {
    const draft = action();
    const amount = () => draft.steps()[0].fields()!;
    placeErrors({ 'actions[0].steps[0].amount': 'odd' }, [draft]);
    expect(draft.validate()).toBe(true);

    placeErrors({ 'actions[0].steps[0].amount': 'odd' }, [draft]);
    amount().control(getAllFields(amount().schema).find(({ name }) => name === 'amount')!).setValue(3);
    expect(marked(amount())).toEqual([]);
  });
});
