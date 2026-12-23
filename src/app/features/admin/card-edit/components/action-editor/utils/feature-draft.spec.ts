import { HttpErrorResponse } from '@angular/common/http';
import { AdminFeatureAction } from '../../../../../../shared/models/feature-action-api.model';
import { getAllFields } from '../../../../../../shared/components/entity-form/entity-form.utils';
import { ActionDraft } from './action-draft';
import { FeatureDraft } from './feature-draft';

const action = (id: number, label: string): AdminFeatureAction => ({
  id,
  actionType: 'ACTIVE',
  label,
  requiresGm: false,
  vaultOnUse: false,
  steps: [{ id: id * 10, stepType: 'NARRATIVE', rendersChip: false, text: `${label} text` }],
});

const LAMP = action(1, 'Lamp');
const WICK = action(2, 'Wick');

function loaded(...actions: AdminFeatureAction[]): FeatureDraft {
  const draft = new FeatureDraft();
  draft.load(actions, ['Ember']);
  return draft;
}

function rename(draft: ActionDraft, label: string): void {
  draft.fields.control(getAllFields(draft.fields.schema).find(({ name }) => name === 'label')!).setValue(label);
}

const labels = (draft: FeatureDraft) => draft.request().map(({ label }) => label);
const refused = (error: unknown, status = 400) => new HttpErrorResponse({ status, error });

describe('FeatureDraft', () => {
  it('is only dirty while something differs from what was saved', () => {
    const draft = loaded(LAMP, WICK);
    expect(draft.dirty()).toBe(false);

    draft.moveAction(draft.actions()[0], 1);
    expect(labels(draft)).toEqual(['Wick', 'Lamp']);
    expect(draft.dirty()).toBe(true);

    draft.moveAction(draft.actions()[1], -1);
    expect(draft.dirty()).toBe(false);
  });

  it('is dirty while a field that was just asked for is still empty', () => {
    const draft = loaded(LAMP);
    const { fields } = draft.actions()[0];
    const limit = fields.control(getAllFields(fields.schema).find(({ name }) => name === 'limit')!);

    limit.setValue('NUMBER');
    expect(draft.dirty()).toBe(true);
    limit.setValue('NONE');
    expect(draft.dirty()).toBe(false);
  });

  it('counts the saved actions a save would delete', () => {
    const draft = loaded(LAMP, WICK);
    draft.addAction().removed.set(true);
    expect(draft.deletions()).toBe(0);

    draft.actions()[0].removed.set(true);
    expect(draft.deletions()).toBe(1);
    expect(labels(draft)).toEqual(['Wick']);

    draft.actions()[0].removed.set(false);
    expect(draft.deletions()).toBe(0);
    expect(draft.dirty()).toBe(false);
  });

  it('starts a new action open, with one step to fill in', () => {
    const draft = loaded();
    const added = draft.addAction();
    expect([added.open(), added.steps().length, added.steps()[0].open()]).toEqual([true, 1, true]);
    expect(added.request().id).toBeUndefined();
    expect(draft.validate()).toBe(false);
    expect(draft.problems()).toEqual(['Nothing was saved yet. Finish the marked fields first.']);
  });

  it('takes the new ids after a save and keeps the rows as they are', () => {
    const draft = loaded(LAMP);
    const added = draft.addAction();
    rename(added, 'Glass');
    const [step] = added.steps();
    step.kindControl.setValue('NARRATIVE');
    step.fields()!.control(getAllFields(step.fields()!.schema).find(({ name }) => name === 'text')!).setValue('Glass text');
    draft.actions()[0].removed.set(true);

    draft.markSaved([{ ...action(9, 'Glass') }]);

    expect(draft.actions()).toEqual([added]);
    expect(added.id()).toBe(9);
    expect(added.open()).toBe(true);
    expect([draft.dirty(), draft.deletions()]).toEqual([false, 0]);
  });

  it('waits for the next save before it marks fields that only now show', () => {
    const draft = loaded(LAMP);
    draft.validate();
    draft.markSaved([LAMP]);
    const [lamp] = draft.actions();
    expect([lamp.fields.submitted(), lamp.steps()[0].fields()!.submitted()]).toEqual([false, false]);
  });

  describe('when someone else changed the actions', () => {
    it('notices, but not when only the step ids are new', () => {
      const draft = loaded(LAMP);
      expect(draft.changedElsewhere([{ ...LAMP, steps: [{ ...LAMP.steps[0], id: 99 }] }])).toBe(false);
      expect(draft.changedElsewhere([{ ...LAMP, label: 'Torch' }])).toBe(true);
      expect(draft.changedElsewhere([LAMP, WICK])).toBe(true);
    });

    it('can keep its own version, adding again what they deleted', () => {
      const draft = loaded(LAMP, WICK);
      rename(draft.actions()[0], 'Mine');
      draft.theirs.set([{ ...WICK, label: 'Theirs' }]);

      draft.keepMine();

      expect(draft.theirs()).toBeNull();
      expect(draft.request().map(({ id, label }) => [id, label])).toEqual([[undefined, 'Mine'], [2, 'Wick']]);
      expect(draft.changedElsewhere([{ ...WICK, label: 'Theirs' }])).toBe(false);
      expect(draft.dirty()).toBe(true);
    });

    it('can take their version', () => {
      const draft = loaded(LAMP);
      rename(draft.actions()[0], 'Mine');
      draft.theirs.set([{ ...LAMP, label: 'Theirs' }]);

      draft.takeTheirs();

      expect(labels(draft)).toEqual(['Theirs']);
      expect([draft.theirs(), draft.dirty()]).toEqual([null, false]);
    });
  });

  describe('when a save fails', () => {
    it('says so in the server\'s words when it gives a reason', () => {
      const draft = loaded(LAMP);
      draft.showError(refused({ message: 'Action 1 is listed twice' }));
      expect(draft.problems()).toEqual(['Action 1 is listed twice']);
    });

    it('lists what no field can show after the rest', () => {
      const draft = loaded(LAMP);
      draft.showError(refused({ fieldErrors: { 'actions[0].label': 'too long', 'actions[0].steps[0].amount': 'odd' } }));
      expect(draft.problems()).toEqual([
        'The actions weren\'t saved. Correct the marked fields and save again.',
        'Action 1, step 1: odd',
      ]);
    });

    it('does not point to marked fields when there are none', () => {
      const draft = loaded(LAMP);
      draft.showError(refused({ fieldErrors: { body: 'missing or not a valid value' } }));
      expect(draft.problems()).toEqual([
        'The actions weren\'t saved. The server gave this reason:',
        'missing or not a valid value',
      ]);
    });

    it.each([
      ['the connection fails', new HttpErrorResponse({ status: 0, error: new TypeError('Failed to fetch') }), 'Check your connection'],
      ['the server breaks', refused({}, 500), 'Check your connection'],
      ['the admin was signed out', refused({ message: 'Full authentication is required' }, 401), 'signed out'],
    ])('keeps the changes and explains it when %s', (_name, error, text) => {
      const draft = loaded(LAMP);
      rename(draft.actions()[0], 'Torch');
      draft.showError(error);
      expect(draft.problems()[0]).toContain(text);
      expect(labels(draft)).toEqual(['Torch']);
    });
  });
});
