import {
  AdversaryTypeKey,
  BattlePointAdjustments,
  BattlePointAdversaryInstance,
  ChosenAdjustments,
  battleBudget,
  hiddenShare,
  pointsByRow,
  spentPoints,
  suggestedBudget,
} from './battle-points.utils';

function minions(count: number): BattlePointAdversaryInstance[] {
  return Array.from({ length: count }, () => ({ adversaryType: 'MINION' as const }));
}

function repeat(type: AdversaryTypeKey, count: number): AdversaryTypeKey[] {
  return Array.from({ length: count }, () => type);
}

function instance(adversaryType: AdversaryTypeKey): BattlePointAdversaryInstance {
  return { adversaryType };
}

describe('suggestedBudget', () => {
  it('computes (3 * partySize) + 2 with no adjustments', () => {
    expect(suggestedBudget(4)).toBe(14);
  });

  it('defaults adjustments to none when omitted', () => {
    expect(suggestedBudget(4)).toBe(suggestedBudget(4, {}));
  });

  it('handles party size 0', () => {
    expect(suggestedBudget(0)).toBe(2);
  });

  it.each<[keyof BattlePointAdjustments, number]>([
    ['easier', -1],
    ['twoPlusSolos', -2],
    ['bonusDamage', -2],
    ['lowerTier', 1],
    ['noElites', 1],
    ['harder', 2],
  ])('applies the %s adjustment alone as a delta of %d', (key, delta) => {
    expect(suggestedBudget(4, { [key]: true })).toBe(14 + delta);
  });

  it('sums all six adjustments when combined', () => {
    const total = suggestedBudget(4, {
      easier: true,
      twoPlusSolos: true,
      bonusDamage: true,
      lowerTier: true,
      noElites: true,
      harder: true,
    });
    expect(total).toBe(14 + (-1 - 2 - 2 + 1 + 1 + 2));
  });
});

describe('spentPoints', () => {
  it('returns 0 for an empty encounter', () => {
    expect(spentPoints([], 4)).toBe(0);
  });

  it.each([
    [1, 1, 1],
    [1, 2, 1],
    [4, 4, 1],
    [5, 4, 2],
    [8, 4, 2],
    [9, 4, 3],
    [6, 5, 2],
    [6, 6, 1],
  ])('groups %d minions at party size %d into %d point(s)', (minionCount, partySize, expected) => {
    expect(spentPoints(minions(minionCount), partySize)).toBe(expected);
  });

  it('treats party size 0 as 1 for minion grouping', () => {
    expect(spentPoints(minions(3), 0)).toBe(3);
  });

  it.each<[AdversaryTypeKey, number]>([
    ['MINION', 1],
    ['SOCIAL', 1],
    ['SUPPORT', 1],
    ['HORDE', 2],
    ['RANGED', 2],
    ['SKULK', 2],
    ['STANDARD', 2],
    ['LEADER', 3],
    ['BRUISER', 4],
    ['SOLO', 5],
  ])('charges %s at %d point(s) per instance', (type, cost) => {
    if (type === 'MINION') {
      expect(spentPoints(minions(4), 4)).toBe(1);
      return;
    }
    expect(spentPoints([instance(type)], 4)).toBe(cost);
  });

  it('sums non-minion instances independently of party size', () => {
    expect(spentPoints([instance('BRUISER'), instance('STANDARD')], 4)).toBe(6);
  });
});

describe('battleBudget', () => {
  // The server gives the same numbers for these.
  it.each<[string, AdversaryTypeKey[], ChosenAdjustments, number, number]>([
    [
      'the first worked example of the book',
      ['BRUISER', 'BRUISER', 'STANDARD', 'STANDARD', 'MINION', 'MINION', 'MINION', 'MINION'],
      { easier: true }, 13, 13,
    ],
    [
      // The book leaves out the point its own rule gives for having no Bruiser, Horde, Leader or Solo.
      'the second worked example, with the point the book forgets',
      [...repeat('STANDARD', 5), 'RANGED', ...repeat('MINION', 8)],
      {}, 14, 15,
    ],
    [
      'the third worked example',
      ['LEADER', 'BRUISER', 'HORDE', 'HORDE', 'SUPPORT'],
      { bonusDamage: true }, 12, 12,
    ],
  ])('matches %s', (_name, types, chosen, spent, suggested) => {
    expect(battleBudget(types, 4, chosen)).toMatchObject({ spent, suggested, left: suggested - spent });
  });

  it('gives an empty fight neither of the two automatic adjustments', () => {
    expect(battleBudget([], 4)).toEqual({
      spent: 0, suggested: 14, left: 14, adjustments: { twoPlusSolos: false, noElites: false },
    });
  });

  it.each<[AdversaryTypeKey, boolean]>([
    ['MINION', true], ['SOCIAL', true], ['SUPPORT', true], ['RANGED', true], ['SKULK', true], ['STANDARD', true],
    ['HORDE', false], ['LEADER', false], ['BRUISER', false], ['SOLO', false],
  ])('gives the extra point for a lone %s: %s', (type, extra) => {
    expect(battleBudget([type], 4).adjustments.noElites).toBe(extra);
  });

  it('takes two points off from the second Solo on, and only once', () => {
    expect([1, 2, 3].map(count => battleBudget(repeat('SOLO', count), 4).suggested)).toEqual([14, 12, 12]);
  });

  it('keeps what the GM chose', () => {
    expect(battleBudget(['LEADER'], 4, { harder: true, lowerTier: true }).suggested).toBe(17);
  });
});

describe('hiddenShare', () => {
  it('finds nothing where the visible types explain everything', () => {
    const saved = battleBudget(['SOLO', 'STANDARD'], 4);

    expect(hiddenShare(['SOLO', 'STANDARD'], 4, saved)).toEqual({ points: 0, solos: 0, elite: false });
  });

  it.each<[string, AdversaryTypeKey[], AdversaryTypeKey[]]>([
    ['a Bruiser beside a Standard', ['STANDARD'], ['BRUISER']],
    ['a second Solo', ['SOLO'], ['SOLO']],
    ['two Solos and nothing else', [], ['SOLO', 'SOLO']],
    ['a Support in a fight without elites', ['MINION', 'MINION'], ['SUPPORT']],
    ['Minions in the group of the visible ones', ['MINION', 'MINION'], ['MINION']],
  ])('makes the budget come out the same as the server\'s with %s hidden', (_name, visible, hiddenTypes) => {
    const saved = battleBudget([...visible, ...hiddenTypes], 4);

    expect(battleBudget(visible, 4, {}, hiddenShare(visible, 4, saved))).toEqual(saved);
  });
});

describe('pointsByRow', () => {
  it('charges each row for all its adversaries', () => {
    expect(pointsByRow([{ type: 'BRUISER', count: 2 }, { type: 'MINION', count: 5 }], 4)).toEqual([8, 2]);
  });

  it('lets Minions of different kinds share a group, so that the rows add up to the total', () => {
    expect(pointsByRow([{ type: 'MINION', count: 3 }, { type: 'MINION', count: 3 }, { type: 'MINION', count: 2 }], 4))
      .toEqual([1, 1, 0]);
  });
});
