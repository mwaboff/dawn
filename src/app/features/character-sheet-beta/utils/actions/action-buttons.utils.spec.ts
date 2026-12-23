import { describe, expect, it } from 'vitest';
import { FeatureActionResponse, FeatureActionState } from '../../../../shared/models/feature-action-api.model';
import { ActionSheet, ActionSource } from '../../models/card-action.model';
import { actionGroups, hasControls, shownGroups } from './action-buttons.utils';
import {
  action,
  clear,
  damage,
  gain,
  giftChoice,
  modify,
  oakClub,
  roll,
  saved,
  sheet,
  sling,
  source,
  spend,
} from './testing/action-fixtures';

/** The buttons of the first action. */
const buttonsOf = (
  only: FeatureActionResponse,
  extra: Partial<ActionSource> = {},
  sheetExtra: Partial<ActionSheet> = {},
) => actionGroups(source(only, extra), sheet(sheetExtra))[0]?.buttons ?? [];

const firstOf = (...args: Parameters<typeof buttonsOf>) => buttonsOf(...args)[0];

describe('button text', () => {
  it.each([
    { step: spend('HOPE', 1), text: 'Spend 1 Hope' },
    { step: spend('STRESS', 2), text: 'Mark 2 Stress' },
    { step: spend('ARMOR_SLOT', 1), text: 'Mark 1 Armor' },
    { step: spend('TOKEN', 1), text: 'Spend 1 token' },
    { step: spend('HOPE', 'any number of Hope'), text: 'Spend Hope…' },
    { step: gain('HOPE', 1), text: 'Gain 1 Hope' },
    { step: gain('TOKEN', 8), text: 'Place 8 tokens' },
    { step: gain('TOKEN', 'equal to your Presence'), text: 'Place tokens…' },
    { step: gain('COUNTDOWN_TICK', 8), text: 'Start countdown (8)' },
    { step: clear('HIT_POINT', 2), text: 'Clear 2 HP' },
    { step: clear('STRESS', '1d4'), text: 'Clear 1d4 Stress' },
    { step: roll('SPELLCAST'), text: 'Cast' },
    { step: roll('ATTACK'), text: 'Attack' },
    { step: roll('REACTION'), text: 'Reaction Roll' },
    { step: roll('TRAIT', { trait: 'PRESENCE' }), text: 'Presence Roll' },
    { step: roll('FLAT', { damage: { diceCount: 1, diceType: 'D6' } }), text: 'Roll 1d6' },
    { step: roll('FLAT', { damage: { diceType: 'D4' }, aggregation: 'MAX' }), text: 'Roll 2d4 (highest)' },
    {
      step: roll('FLAT', { damage: { diceType: 'D20', diceCountExpression: 'your Spellcast trait' } }),
      text: 'Roll d20s…',
    },
    {
      step: damage({ diceCount: 3, diceType: 'D10', modifier: 3, damageType: 'MAGIC' }),
      text: 'Damage (3d10+3 mag)',
    },
    { step: damage({ diceCount: 1, diceType: 'D8', modifier: -1 }), text: 'Damage (1d8-1)' },
    { step: damage({ diceType: 'D6', damageType: 'PHYSICAL' }), text: 'Damage (2d6 phy)' },
    { step: damage({ diceType: 'D8', diceCountExpression: 'your Spellcast trait', damageType: 'MAGIC' }), text: 'Damage…' },
    { step: damage({ diceCount: 1, diceType: 'D8', modifier: 0 }), text: 'Damage (1d8)' },
    // Neither a type nor a modifier: extra dice for another damage roll.
    { step: damage({ diceCount: 1, diceType: 'D10' }), text: 'Bonus damage (1d10)' },
    { step: damage({ diceType: 'D8', diceCountExpression: 'your Spellcast trait' }), text: 'Bonus damage…' },
  ])('says "$text"', ({ step, text }) => {
    expect(firstOf(action([step]), { tokens: 1 }).text).toBe(text);
  });

  it('names damage after its option, with the options joined by "or"', () => {
    const option = (choiceOption: string) => ({ choiceGroup: 'weather', choiceOption });
    const buttons = buttonsOf(action([
      damage({ diceCount: 2, diceType: 'D8' }, option('falling_ash')),
      damage({ diceCount: 1, diceType: 'D12' }, option('hail')),
    ]));

    expect(buttons.map(({ text, orBefore }) => ({ text, orBefore }))).toEqual([
      { text: 'Falling ash (2d8)', orBefore: false },
      { text: 'Hail (1d12)', orBefore: true },
    ]);
  });
});

describe('which steps get a button', () => {
  it('leaves out steps that would do nothing when pressed', () => {
    const group = action([
      { id: 1, stepType: 'NEGATE_EFFECT', rendersChip: true },
      { id: 1, stepType: 'NARRATIVE', rendersChip: false },
      gain('HOPE', 1, { payer: 'ALLY' }),
      damage({ diceCount: 1, diceType: 'D6' }, { roller: 'TARGET' }),
      spend('LANTERN_OIL', 1),
      spend('HOPE', 1, { rendersChip: false }),
    ]);

    expect(actionGroups(source(group), sheet())).toEqual([]);
  });

  it.each([
    {
      name: 'dice for what was just spent',
      steps: [
        spend('HOPE', 'any number of Hope'),
        damage({ diceType: 'D6', diceCountExpression: 'a d6 for each Hope spent' }),
      ],
      text: 'Spend Hope…',
    },
    {
      name: 'Hope for what was just marked',
      steps: [spend('STRESS', 'any number of Stress'), gain('HOPE', 'a Hope for each Stress marked')],
      text: 'Mark Stress…',
    },
    {
      name: 'healing equal to a roll',
      steps: [
        roll('FLAT', { damage: { diceCount: 1, diceType: 'D6' } }),
        clear('HIT_POINT', 'equal to the result'),
      ],
      text: 'Clear 1d6 HP',
    },
    {
      name: 'rolling and clearing the dice on the card',
      steps: [
        roll('FLAT', { damage: { diceType: 'D8', diceCountExpression: 'the dice on this card' } }),
        clear('TOKEN', 'all the dice on this card'),
      ],
      text: 'Roll 3d8 and clear tokens',
    },
  ])('gives $name one button', ({ steps, text }) => {
    const buttons = buttonsOf(action(steps), { tokens: 3 });

    expect(buttons.map(button => button.text)).toEqual([text]);
  });

  it('keeps dice in a later action apart from what was spent', () => {
    const groups = actionGroups(source([
      action([spend('STRESS', 'any number of Stress')], { id: 1 }),
      action([damage({ diceType: 'D20', diceCountExpression: 'the Stress marked' })], { id: 2 }),
    ]), sheet());

    expect(groups.map(group => group.buttons.map(button => button.text))).toEqual([['Mark Stress…'], ['Bonus damage…']]);
  });
});

describe('what the character can afford', () => {
  it.each([
    { name: 'Hope', step: spend('HOPE', 5), blocked: 'Needs 5 Hope' },
    { name: 'tokens', step: spend('TOKEN', 1), blocked: 'Needs 1 token' },
    { name: 'the least a card allows', step: spend('HOPE', '5 or more Hope'), blocked: 'Needs 5 Hope' },
    { name: 'a chosen number of tokens', step: spend('TOKEN', 'any number of tokens'), blocked: 'Needs 1 token' },
    { name: 'Armor', step: spend('ARMOR_SLOT', 4), blocked: 'Needs 4 free Armor' },
    { name: 'enough Hope', step: spend('HOPE', 4), blocked: null },
  ])('checks $name', ({ step, blocked }) => {
    expect(firstOf(action([step])).blocked).toBe(blocked);
  });

  it.each([
    { step: gain('HOPE', 1), extra: { hopeMarked: 6 }, blocked: 'Your Hope is full' },
    { step: clear('STRESS', 1), extra: { stressMarked: 0 }, blocked: 'No Stress marked' },
    { step: clear('HIT_POINT', '1d4'), extra: { hitPointMarked: 0 }, blocked: 'No HP marked' },
    { step: gain('HOPE', 3), extra: { hopeMarked: 5 }, blocked: null },
  ])('says "$blocked" when there is nothing to restore', ({ step, extra, blocked }) => {
    expect(firstOf(action([step]), {}, extra).blocked).toBe(blocked);
  });

  it.each([
    { name: 'tokens', step: gain('TOKEN', 'equal to your Spellcast trait'), blocked: 'Your Spellcast trait is 0' },
    { name: 'tokens "up to"', step: gain('TOKEN', 'up to your Spellcast trait'), blocked: 'Your Spellcast trait is 0' },
    {
      name: 'damage dice',
      step: damage({ diceType: 'D8', diceCountExpression: 'your Spellcast trait' }),
      blocked: 'Your Spellcast trait is 0',
    },
    { name: 'cards of a domain', step: gain('TOKEN', 'the number of Moss domain cards'), blocked: 'You have 0 Moss cards' },
    { name: 'a printed minimum', step: gain('TOKEN', 'equal to your Spellcast trait (minimum 1)'), blocked: null },
  ])('checks that $name come to something', ({ step, blocked }) => {
    expect(firstOf(action([step]), {}, { spellcastTrait: 0 }).blocked).toBe(blocked);
  });

  it('stops a card filling past "up to your Spellcast trait"', () => {
    const refill = action([gain('TOKEN', 'up to your Spellcast trait')]);

    expect(firstOf(refill, { tokens: 3 })).toMatchObject({ blocked: 'Already has 3 tokens', question: null });
  });

  it.each([
    { name: 'free Stress', extra: { stressMarked: 4 }, needsHitPoint: false, blocked: null },
    { name: 'too little free Stress', extra: { stressMarked: 5 }, needsHitPoint: true, blocked: null },
    {
      name: 'neither Stress nor HP free',
      extra: { stressMarked: 6, hitPointMarked: 7 },
      needsHitPoint: true,
      blocked: 'No free Stress or HP',
    },
  ])('with $name', ({ extra, needsHitPoint, blocked }) => {
    expect(firstOf(action([spend('STRESS', 2)]), {}, extra)).toMatchObject({ needsHitPoint, blocked });
  });

  it('asks nothing when a chosen amount of Stress has none free', () => {
    const button = firstOf(action([spend('STRESS', 'any number of Stress')]), {}, { stressMarked: 6 });

    expect(button).toMatchObject({ needsHitPoint: true, blocked: null, question: null });
  });
});

describe('limited uses', () => {
  const marks = (only: FeatureActionResponse, extra: Partial<ActionSource> = {}) =>
    buttonsOf(only, extra).map(({ marksUse, blocked }) => ({ marksUse, blocked }));

  it('marks the use with the first button, and blocks only that one once it is spent', () => {
    const limited = action([spend('HOPE'), clear('HIT_POINT')], { usesMax: 1, resetCadence: 'LONG_REST' });

    expect(marks(limited, { states: [saved({ used: 1 })] })).toEqual([
      { marksUse: true, blocked: 'Used until your next long rest' },
      { marksUse: false, blocked: null },
    ]);
  });

  it('marks the use with whichever option opens the action', () => {
    const option = (choiceOption: string) => ({ choiceGroup: 'relief', choiceOption });
    const limited = action(
      [clear('STRESS', 3, option('stress')), clear('HIT_POINT', 1, option('hp'))],
      { usesMax: 1, resetCadence: 'ANY_REST' },
    );

    expect(marks(limited, { states: [saved({ used: 1 })] })).toEqual([
      { marksUse: true, blocked: 'Used until your next rest' },
      { marksUse: true, blocked: 'Used until your next rest' },
    ]);
  });

  it('leaves the use to what follows a roll when only a success spends it', () => {
    const limited = action([roll('SPELLCAST'), spend('HOPE')], { usesMax: 1, consumesUseOn: 'SUCCESS' });

    expect(marks(limited)).toEqual([{ marksUse: false, blocked: null }, { marksUse: true, blocked: null }]);
  });

  it('does not spend that use on a cost paid before the roll', () => {
    const limited = action([spend('HOPE'), roll('ATTACK'), clear('STRESS')], { usesMax: 1, consumesUseOn: 'SUCCESS' });

    expect(marks(limited).map(({ marksUse }) => marksUse)).toEqual([false, false, true]);
  });

  it('spends the use with the first button when the roll belongs to another action', () => {
    const limited = action([spend('STRESS'), clear('HIT_POINT')], { usesMax: 1, consumesUseOn: 'SUCCESS' });

    expect(marks(limited).map(({ marksUse }) => marksUse)).toEqual([true, false]);
  });

  it('leaves the use to the player when nothing follows the roll', () => {
    const limited = action([roll('SPELLCAST')], { usesMax: 1, consumesUseOn: 'SUCCESS' });

    expect(marks(limited)).toEqual([{ marksUse: false, blocked: null }]);
  });

  it.each([
    { max: 1, resetCadence: 'ANY_REST' as const, label: 'Once per rest' },
    { max: 2, resetCadence: 'SESSION' as const, label: '2 times per session' },
    { max: 1, resetCadence: undefined, label: 'Once' },
  ])('labels the uses "$label", even with no buttons', ({ max, resetCadence, label }) => {
    const limited = action([], { usesMax: max, resetCadence });

    const [group] = actionGroups(source(limited, { states: [saved({ used: 1 })] }), sheet());

    expect(group).toMatchObject({ buttons: [], uses: { used: 1, max, label } });
  });
});

describe('effects', () => {
  const switchOf = (only: FeatureActionResponse, extra: Partial<ActionSource> = {}) =>
    actionGroups(source(only, extra), sheet())[0].switch;

  it('gives a toggle a switch, turned on by paying but not by rolling', () => {
    const toggle = action([roll('SPELLCAST'), spend('HOPE')], { actionType: 'TOGGLE' });

    expect(switchOf(toggle)).toEqual({ on: false, blocked: null, marksUse: false });
    expect(buttonsOf(toggle).map(button => button.switchesOn)).toEqual([false, true]);
  });

  it('gives a toggle that only places tokens no switch', () => {
    const toggle = action([gain('TOKEN', 2)], { actionType: 'TOGGLE' });

    expect(switchOf(toggle)).toBeNull();
    expect(firstOf(toggle).switchesOn).toBe(false);
  });

  it('spends the use of a toggle without buttons when it is switched on', () => {
    const toggle = action(
      [modify({ target: 'EVASION', operation: 'ADD', value: 1 })],
      { actionType: 'TOGGLE', usesMax: 1, resetCadence: 'LONG_REST' },
    );

    expect(switchOf(toggle)).toEqual({ on: false, blocked: null, marksUse: true });
    // Once the use is spent it can only be switched off.
    expect(switchOf(toggle, { states: [saved({ used: 1, active: true })] }))
      .toEqual({ on: true, blocked: null, marksUse: true });
    expect(switchOf(toggle, { states: [saved({ used: 1 })] }))
      .toEqual({ on: false, blocked: 'Used until your next long rest', marksUse: true });
  });

  it.each([
    { name: 'a passive', actionType: 'PASSIVE' as const, active: false, value: 1, advantage: 'advantage' },
    { name: 'a toggle that is on', actionType: 'TOGGLE' as const, active: true, value: -1, advantage: 'disadvantage' },
    { name: 'a toggle that is off', actionType: 'TOGGLE' as const, active: false, value: 1, advantage: null },
  ])('tags $name with $advantage', ({ actionType, active, value, advantage }) => {
    const effect = action(
      [spend('HOPE'), modify({ target: 'ADVANTAGE', operation: 'ADD', value })],
      { actionType },
    );

    expect(actionGroups(source(effect, { states: [saved({ active })] }), sheet())[0].advantage).toBe(advantage);
  });

  it('offers a one-time choice, then shows what was chosen and offers to change it', () => {
    const groupOf = (states: FeatureActionState[]) =>
      actionGroups(source({ ...giftChoice, usesMax: 1 }, { states }), sheet())[0];

    const open = groupOf([]);
    const made = groupOf([saved({ chosenOptions: ['calm', 'health'] })]);

    expect(open).toMatchObject({ label: null, uses: null, buttons: [{ kind: 'choice', text: 'Choose 2 benefits…' }] });
    expect(made).toMatchObject({ label: '+1 Stress slot, +1 Hit Point slot', buttons: [{ text: 'Change…' }] });
  });
});

describe('a use that only a success spends', () => {
  const summon = action(
    [roll('SPELLCAST'), gain('TOKEN', 8), spend('HOPE')],
    { usesMax: 1, consumesUseOn: 'SUCCESS', resetCadence: 'LONG_REST' },
  );

  it('blocks the roll and the button that spent it, so a double press can’t repeat it', () => {
    const buttons = buttonsOf(summon, { states: [saved({ used: 1 })] });

    expect(buttons.map(({ blocked }) => blocked))
      .toEqual(['Used until your next long rest', 'Used until your next long rest', null]);
  });
});

describe('attacks', () => {
  it('offer the traits of the equipped weapons', () => {
    expect(firstOf(action([roll('ATTACK')]), {}, { attackTraits: [oakClub, sling] }).attackTraits)
      .toEqual([oakClub, sling]);
  });

  it('use only the primary weapon when the card says so', () => {
    const description = 'Make an attack with your primary weapon and step back.';

    expect(firstOf(action([roll('ATTACK')]), { description }, { attackTraits: [oakClub, sling] }).attackTraits)
      .toEqual([oakClub]);
  });
});

describe('the advantage menu', () => {
  const d6 = { diceCount: 2, diceType: 'D6' as const };

  it.each([
    { name: 'a Spellcast Roll', steps: [roll('SPELLCAST')], offered: true },
    { name: 'an attack', steps: [roll('ATTACK')], offered: true },
    { name: 'a trait roll', steps: [roll('TRAIT', { trait: 'AGILITY' })], offered: true },
    { name: 'a reaction roll', steps: [roll('REACTION')], offered: true },
    { name: 'a dice pool', steps: [roll('FLAT', { damage: d6 })], offered: false },
    { name: 'a "highest die" roll', steps: [roll('FLAT', { damage: d6, aggregation: 'MAX' })], offered: false },
    { name: 'damage', steps: [damage(d6)], offered: false },
    { name: 'a roll that decides how much clears', steps: [clear('STRESS', '1d4')], offered: false },
    {
      name: 'a cost with its dice',
      steps: [spend('HOPE', 'any number of Hope'), damage({ diceType: 'D6', diceCountExpression: 'the Hope spent' })],
      offered: false,
    },
  ])('for $name is $offered', ({ steps, offered }) => {
    expect(firstOf(action(steps)).allowsAdvantage).toBe(offered);
  });
});

describe('kind', () => {
  it.each([
    { step: spend('HOPE'), kind: 'cost' },
    { step: gain('HOPE'), kind: 'gain' },
    { step: roll('SPELLCAST'), kind: 'roll' },
    { step: damage({ diceType: 'D6' }), kind: 'damage' },
  ])('is $kind', ({ step, kind }) => {
    expect(firstOf(action([step])).kind).toBe(kind);
  });
});

describe('a loadout condition', () => {
  const gated = action([spend('HOPE')], { synergyGate: { domainId: 2, domain: 'Ember', minCount: 3 } });

  it('hides the action until enough cards are equipped', () => {
    expect(buttonsOf(gated)).toEqual([]);
    expect(buttonsOf(gated, {}, { loadoutDomains: ['Ember', 'Ember', 'Ember'] })).toHaveLength(1);
  });
});

describe('shownGroups', () => {
  const card = source(action([spend('HOPE'), roll('SPELLCAST')], { actionType: 'TOGGLE', usesMax: 1 }));

  it('gives the owner everything', () => {
    const [group] = shownGroups(card, sheet(), true);

    expect(group.buttons.map(({ text }) => text)).toEqual(['Spend 1 Hope', 'Cast']);
    expect(group.uses).not.toBeNull();
    expect(group.switch).not.toBeNull();
  });

  it('gives anyone else only the rolls', () => {
    const [group] = shownGroups(card, sheet(), false);

    expect(group.buttons.map(({ text }) => text)).toEqual(['Cast']);
    expect(group).toMatchObject({ uses: null, switch: null });
  });
});

describe('hasControls', () => {
  const gate = { domainId: 2, domain: 'Ember', minCount: 9 };

  it.each([
    { name: 'a cost', card: source(action([spend('HOPE')])), owner: true, viewer: false },
    { name: 'a roll', card: source(action([roll('SPELLCAST')])), owner: true, viewer: true },
    { name: 'tokens left on it', card: source(action([]), { tokens: 2 }), owner: true, viewer: false },
    { name: 'a loadout condition', card: source(action([], { synergyGate: gate })), owner: true, viewer: false },
    { name: 'a one-time choice', card: source(giftChoice), owner: true, viewer: false },
    { name: 'nothing', card: source(action([])), owner: false, viewer: false },
  ])('for $name: owner $owner, viewer $viewer', ({ card, owner, viewer }) => {
    expect(hasControls(card, sheet(), true)).toBe(owner);
    expect(hasControls(card, sheet(), false)).toBe(viewer);
  });
});
