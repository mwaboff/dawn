import { FlowTab } from '../models/flow-step.model';
import { blockedReason, flowPosition, isStepOpen, pickPrompt } from './flow-steps.utils';

const TABS: FlowTab[] = ['a', 'b', 'c', 'd'].map(id => ({ id, label: id.toUpperCase() }));
const unfinished = (...ids: string[]) => new Set(ids);

describe('isStepOpen', () => {
  it('always allows the current step and going back', () => {
    expect(isStepOpen(TABS, 'c', 'c', unfinished('a', 'b', 'c'))).toBe(true);
    expect(isStepOpen(TABS, 'c', 'a', unfinished('a', 'b', 'c'))).toBe(true);
  });

  it('allows going on only when every step before the target is finished', () => {
    expect(isStepOpen(TABS, 'a', 'c', unfinished('c', 'd'))).toBe(true);
    expect(isStepOpen(TABS, 'a', 'c', unfinished('b'))).toBe(false);
  });
});

describe('flowPosition', () => {
  it('names the steps either side of the current one', () => {
    const position = flowPosition(TABS, 'b', unfinished());

    expect(position.number).toBe(2);
    expect([position.previous?.id, position.active?.id, position.next?.id]).toEqual(['a', 'b', 'c']);
  });

  it('has nothing before the first step or after the last', () => {
    expect(flowPosition(TABS, 'a', unfinished()).previous).toBeUndefined();
    expect(flowPosition(TABS, 'd', unfinished()).next).toBeUndefined();
  });

  it('blames the earliest unfinished step for a blocked Next', () => {
    expect(flowPosition(TABS, 'c', unfinished('b', 'c', 'd')).blockedBy?.id).toBe('b');
  });

  it('ignores unfinished steps that come later', () => {
    expect(flowPosition(TABS, 'b', unfinished('c', 'd')).blockedBy).toBeUndefined();
  });

  it('blocks nothing on the last step', () => {
    expect(flowPosition(TABS, 'd', unfinished('d')).blockedBy).toBeUndefined();
  });
});

describe('blockedReason', () => {
  it('is null while Next is open, even if the step has something to say', () => {
    expect(blockedReason(flowPosition(TABS, 'b', unfinished('c')), 'Choose a potion to continue.')).toBeNull();
  });

  it("uses the current step's own wording", () => {
    expect(blockedReason(flowPosition(TABS, 'b', unfinished('b')), 'Choose a potion to continue.'))
      .toBe('Choose a potion to continue.');
  });

  it('falls back to naming the step', () => {
    expect(blockedReason(flowPosition(TABS, 'b', unfinished('b')))).toBe('Finish B to continue.');
  });

  it('names an earlier step instead of speaking for the current one', () => {
    expect(blockedReason(flowPosition(TABS, 'c', unfinished('a', 'c')), 'Choose a potion to continue.'))
      .toBe('Finish A to continue.');
  });
});

describe('pickPrompt', () => {
  it.each([
    [0, 1, 'Choose a stance to continue.'],
    [0, 2, 'Choose 2 stances to continue.'],
    [1, 2, 'Choose 1 more stance to continue.'],
    [1, 3, 'Choose 2 more stances to continue.'],
    [2, 2, null],
  ])('%s of %s picked', (picked, needed, prompt) => {
    expect(pickPrompt('Choose', picked, needed, 'stance')).toBe(prompt);
  });
});
