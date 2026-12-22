import { cardStepPrompt } from './card-step-prompt.utils';

describe('cardStepPrompt', () => {
  it.each(['class', 'subclass', 'community'] as const)('asks for a %s', (step) => {
    expect(cardStepPrompt(step, 0, 2)).toBe(`Choose a ${step} to continue.`);
  });

  it('counts the domain cards still to pick', () => {
    expect(cardStepPrompt('domain-cards', 1, 3)).toBe('Choose 2 more domain cards to continue.');
  });

  it('leaves the other steps to speak for themselves', () => {
    expect(cardStepPrompt('traits', 0, 2)).toBeNull();
  });
});
