import { submitLabel } from './submit-label.utils';

describe('submitLabel', () => {
  it.each([
    [false, false, 'Level Up!'],
    [true, false, 'Leveling Up...'],
    [false, true, 'Finish saving'],
    [true, true, 'Saving...'],
  ])('submitting %s with the level-up saved %s reads "%s"', (submitting, saved, label) => {
    expect(submitLabel(submitting, saved)).toBe(label);
  });
});
