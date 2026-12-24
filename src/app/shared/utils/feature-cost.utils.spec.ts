import { describe, expect, it } from 'vitest';

import { alwaysCostsFear, featureCosts } from './feature-cost.utils';

const costsOf = (description: string) => featureCosts({ name: 'Tidal Grasp', description }).map(({ resource, amount }) => `${amount} ${resource}`);
const spotlightsOwner = (description: string, owner = 'Marsh Warden', name = 'Tidal Grasp') => featureCosts({ name, description }, owner).some(cost => cost.spotlightsOwner);

describe('featureCosts', () => {
  it.each([
    ['Spend a Fear to flood the room.', ['1 fear']],
    ['Mark 2 Stress to flood the room.', ['2 stress']],
    ['*Mark a Stress* to flood the room.', ['1 stress']],
    ['Mark an HP to flood the room.', ['1 hitPoints']],
    ['When a PC falls, you can spend two Fear to flood the room.', ['2 fear']],
    ['Once per scene, spend a Fear and mark a Stress to flood the room.', ['1 fear', '1 stress']],
    ['Mark a Stress to flood the room. You can spend a Fear to do so twice.', ['1 stress', '1 fear']],
    ['Spend a bag of salt (or a Fear) to flood the room.', ['1 fear']],
    ['Spend 2 Fears to flood the room.', ['2 fear']],
    ['Mark a Hit Point to flood the room.', ['1 hitPoints']],
    ['Mark 2 Hit Points to flood the room.', ['2 hitPoints']],
    ['Choose one:\n• Spend a Fear to flood the room.\n- Mark a Stress to drain it.', ['1 fear', '1 stress']],
  ])('reads what the GM pays: %s', (description, expected) => {
    expect(costsOf(description)).toEqual(expected);
  });

  it.each([
    'On a success, the target must mark a Stress.',
    'A PC can mark a Stress to hold on.',
    'Targets take 2d6 damage, mark a Stress, and are Hidden.',
    'When you spend a Fear, the water rises.',
    'It can act three times in a turn. Spend Fear as usual for that.',
    'You must spend a Fear to spotlight the Warden.',
    'You gain a Fear.',
  ])('leaves out what is no cost, or not one of the GM: %s', description => {
    expect(costsOf(description)).toEqual([]);
  });

  it('counts one at a time where the GM decides how many', () => {
    expect(featureCosts({ name: 'Tidal Grasp', description: 'Mark any number of Stress to pull as many targets.' }))
      .toEqual([{ resource: 'stress', amount: 1, isRepeatable: true }]);
  });

  it.each(['Spend a Fear per PC to flood the room.', 'Spend a Fear for each PC to flood the room.'])('can be paid more than once: %s', description => {
    expect(featureCosts({ name: 'Tidal Grasp', description })).toEqual([{ resource: 'fear', amount: 1, isRepeatable: true }]);
  });

  it('is paid once if what follows "for each" is not the party', () => {
    expect(featureCosts({ name: 'Tidal Grasp', description: 'Spend a Fear to force each PC nearby to roll.' })).toEqual([{ resource: 'fear', amount: 1 }]);
  });

  it.each([
    'Mark a Stress to spotlight the Warden without a Fear.',
    'Spend a Fear to pull a target close, then spotlight the Marsh Warden again.',
    'Mark a Stress to dive to any place, and spotlight them again.',
    'When somebody bleeds, you can spend a Fear to spotlight all Marsh Wardens nearby.',
    'Spend 2 Fear to spotlight the Warden and up to three allies.',
  ])('knows that paying puts the adversary itself in the spotlight: %s', description => {
    expect(spotlightsOwner(description)).toBe(true);
  });

  it.each([
    'Mark a Stress to spotlight 1d4 allies.',
    'Spend a Fear to spotlight two other Wardens.',
    'Spend a Fear to spotlight all Marsh Imps nearby.',
    'When you spotlight the Warden, mark a Stress to also spotlight an ally.',
    'Spend a Fear to call an Imp, which immediately takes the spotlight.',
  ])('knows that it only spotlights others: %s', description => {
    expect(spotlightsOwner(description)).toBe(false);
  });

  it('leaves the spotlight of a Group Attack to its own button, because it costs a Fear of its own', () => {
    const description = 'Spend a Fear to pick a target and spotlight all Reed Imps nearby.';

    expect(spotlightsOwner(description, 'Reed Imp', 'Group Attack')).toBe(false);
    expect(spotlightsOwner(description, 'Reed Imp', 'Feast')).toBe(true);
  });
});

describe('alwaysCostsFear', () => {
  it('is for an adversary whose first spotlight is not free either', () => {
    expect(alwaysCostsFear(['It is slow.', 'You must spend a Fear to spotlight the Warden.'])).toBe(true);
    expect(alwaysCostsFear(['Spend a Fear to spotlight the Warden again.'])).toBe(false);
  });
});
