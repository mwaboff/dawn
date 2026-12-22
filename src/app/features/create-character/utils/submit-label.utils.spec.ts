import { submitLabel } from './submit-label.utils';

describe('submitLabel', () => {
  it.each([
    [false, null, 'Create Character'],
    [true, null, 'Creating Character...'],
    [false, 42, 'Finish saving'],
    [true, 42, 'Saving...'],
  ])('submitting %s with sheet %s reads "%s"', (submitting, sheetId, label) => {
    expect(submitLabel(submitting, sheetId)).toBe(label);
  });
});
