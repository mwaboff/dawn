import { describe, expect, it } from 'vitest';
import { FeatureActionResponse } from '../../../../shared/models/feature-action-api.model';
import { ActionSheet, ActionSource, PressChoice } from '../../models/card-action.model';
import { actionGroups } from './action-buttons.utils';
import { dieRolled, openQuestion, pressUpdate, rollRequest, switchUpdate } from './action-press.utils';
import {
  action,
  clear,
  damage,
  gain,
  modify,
  oakClub,
  roll,
  saved,
  sheet,
  sling,
  source,
  spend,
} from './testing/action-fixtures';

interface Setup {
  choice?: PressChoice;
  card?: Partial<ActionSource>;
  stats?: Partial<ActionSheet>;
}

/** Presses the first button of an action. */
function press(only: FeatureActionResponse, { choice, card, stats }: Setup = {}) {
  const from = source(only, card);
  const current = sheet(stats);
  const [button] = actionGroups(from, current)[0].buttons;
  return { update: pressUpdate(button, from, current, choice), roll: rollRequest(button, from, current, choice), button };
}

const tokens = (count: number) => ({ cardTokens: [{ cardId: 7, tokens: count }] });
const state = (values: object) => ({ featureActionStates: [{ cardId: 7, actionId: 41, ...values }] });

describe('openQuestion', () => {
  const balancedClub = { ...oakClub, bonuses: [{ label: 'Balanced', value: 1 }] };

  it.each([
    { name: 'nothing for a fixed cost', step: spend('HOPE'), stats: {}, asked: null, answer: {} },
    { name: 'how many', step: spend('HOPE', 'any number of Hope'), stats: {}, asked: 'amount', answer: { amount: 2 } },
    { name: 'which weapon', step: roll('ATTACK'), stats: { attackTraits: [oakClub, sling] }, asked: 'attack', answer: { attackTrait: sling } },
    { name: 'which weapon when only one has a bonus', step: roll('ATTACK'), stats: { attackTraits: [oakClub, balancedClub] }, asked: 'attack', answer: { attackTrait: oakClub } },
    { name: 'nothing for two weapons that roll the same', step: roll('ATTACK'), stats: { attackTraits: [oakClub, oakClub] }, asked: null, answer: {} },
    { name: 'about the Hit Point', step: spend('STRESS'), stats: { stressMarked: 6 }, asked: 'hitPoint', answer: { hitPointAllowed: true } },
  ])('asks $name, once', ({ step, stats, asked, answer }) => {
    const from = source(action([step]));
    const [button] = actionGroups(from, sheet(stats))[0].buttons;

    expect(openQuestion({ source: from, button, choice: {} })).toBe(asked);
    expect(openQuestion({ source: from, button, choice: answer })).toBeNull();
  });
});

describe('dieRolled', () => {
  it.each([
    { name: 'no die for a cost', step: spend('HOPE'), die: null },
    { name: 'a d12 for a duality roll', step: roll('SPELLCAST'), die: 'd12' },
    { name: 'the damage die', step: damage({ diceType: 'D8' }), die: 'd8' },
    { name: 'the die that decides how much clears', step: clear('STRESS', '1d4'), die: 'd4' },
  ])('is $name', ({ step, die }) => {
    const from = source(action([step]));

    expect(dieRolled(actionGroups(from, sheet())[0].buttons[0], from, sheet())).toBe(die);
  });
});

describe('pressUpdate', () => {
  it.each([
    { name: 'spends Hope', step: spend('HOPE', 3), update: { hopeMarked: 1 } },
    { name: 'marks Stress', step: spend('STRESS', 1), update: { stressMarked: 3 } },
    { name: 'marks Armor', step: spend('ARMOR_SLOT', 1), update: { armorMarked: 2 } },
    { name: 'spends a token', step: spend('TOKEN', 1), update: tokens(2) },
    { name: 'gains Hope up to the maximum', step: gain('HOPE', 5), update: { hopeMarked: 6 } },
    { name: 'clears no more than is marked', step: clear('STRESS', 3), update: { stressMarked: 0 } },
    { name: 'adds tokens to those already there', step: gain('TOKEN', 2), update: tokens(5) },
    { name: 'starts a countdown at its number', step: gain('COUNTDOWN_TICK', 8), update: tokens(8) },
    { name: 'changes nothing for a roll', step: roll('SPELLCAST'), update: {} },
  ])('$name', ({ step, update }) => {
    expect(press(action([step]), { card: { tokens: 3 } }).update).toEqual(update);
  });

  it('marks the free Stress and 1 Hit Point when there is not enough', () => {
    const { update } = press(action([spend('STRESS', 4)]), { stats: { stressMarked: 5 } });

    expect(update).toEqual({ stressMarked: 6, hitPointMarked: 4 });
  });

  it('marks 1 Hit Point for a chosen amount of Stress with none free', () => {
    const { update } = press(action([spend('STRESS', 'any number of Stress')]), { stats: { stressMarked: 6 } });

    expect(update).toEqual({ hitPointMarked: 4 });
  });

  it('takes the least the card allows when too little Stress is free to choose', () => {
    const { update } = press(action([spend('STRESS', '2 or more Stress')]), { stats: { stressMarked: 5 } });

    expect(update).toEqual({ stressMarked: 6, hitPointMarked: 4 });
  });

  it('carries the chosen amount into the second half of the press', () => {
    const swap = action([spend('STRESS', 'any number of Stress'), gain('HOPE', 'a Hope for each Stress marked')]);

    expect(press(swap, { choice: { amount: 2 } }).update).toEqual({ stressMarked: 4, hopeMarked: 6 });
  });

  it('clears what was rolled', () => {
    const { update, button } = press(action([clear('HIT_POINT', '1d4')]), { choice: { rollTotal: 2 } });

    expect(button.needsRollTotal).toBe(true);
    expect(update).toEqual({ hitPointMarked: 1 });
  });

  it('takes the dice it rolled off the card', () => {
    const release = action([
      roll('FLAT', { damage: { diceType: 'D8', diceCountExpression: 'the dice on this card' } }),
      clear('TOKEN', 'all the dice on this card'),
    ]);

    const pressed = press(release, { card: { tokens: 3 } });

    expect(pressed.roll?.dice).toEqual([{ type: 'd8', count: 3 }]);
    expect(pressed.update).toEqual(tokens(0));
  });

  it('marks a use and switches the effect on in the same save as the cost', () => {
    const toggle = action([spend('HOPE')], { actionType: 'TOGGLE', usesMax: 2 });

    expect(press(toggle, { card: { states: [saved({ used: 1 })] } }).update)
      .toEqual({ hopeMarked: 3, ...state({ used: 2, active: true }) });
  });

  it('sends no "active" for an action that is not a toggle', () => {
    expect(press(action([spend('HOPE')], { usesMax: 1 })).update).toEqual({ hopeMarked: 3, ...state({ used: 1 }) });
  });

  it('sends no state when nothing about it changes', () => {
    const toggle = action([spend('HOPE')], { actionType: 'TOGGLE' });

    expect(press(toggle, { card: { states: [saved({ active: true })] } }).update).toEqual({ hopeMarked: 3 });
  });
});

describe('rollRequest', () => {
  it('rolls a Spellcast Roll with its difficulty and advantage', () => {
    const { roll: request } = press(action([roll('SPELLCAST', { difficulty: 14 })]), { choice: { advantage: 'advantage' } });

    expect(request).toMatchObject({
      includeDuality: true,
      modifiers: [{ label: 'Spellcast', value: 3 }],
      advantage: 'advantage',
      reaction: false,
      label: 'Lantern Wall Spellcast Roll (14)',
    });
  });

  it.each([
    { step: roll('REACTION'), modifier: { label: 'Spellcast', value: 3 }, label: 'Lantern Wall Reaction Roll' },
    {
      step: roll('TRAIT', { trait: 'INSTINCT' }),
      modifier: { label: 'Instinct', value: 2 },
      label: 'Lantern Wall Instinct Roll',
    },
    { step: roll('ATTACK'), modifier: { label: 'Strength', value: 1 }, label: 'Lantern Wall Attack Roll' },
  ])('rolls a $label', ({ step, modifier, label }) => {
    const { roll: request } = press(action([step]));

    expect(request).toMatchObject({ includeDuality: true, modifiers: [modifier], label });
    expect(request?.reaction).toBe(step.rollType === 'REACTION');
  });

  it('attacks with the weapon the player picked, its own bonus and those of every attack', () => {
    const balancedSling = { ...sling, bonuses: [{ label: 'Balanced', value: 1 }] };
    const stats = { attackTraits: [oakClub, balancedSling], attackBonuses: [{ label: 'Keen Edge', value: 2 }] };

    expect(press(action([roll('ATTACK')]), { choice: { attackTrait: balancedSling }, stats }).roll?.modifiers)
      .toEqual([{ label: 'Agility', value: 3 }, { label: 'Balanced', value: 1 }, { label: 'Keen Edge', value: 2 }]);
  });

  it('rolls printed damage', () => {
    expect(press(action([damage({ diceType: 'D10', modifier: 3, damageType: 'MAGIC' })])).roll).toEqual({
      dice: [{ type: 'd10', count: 2 }],
      includeDuality: false,
      modifiers: [{ label: 'Lantern Wall', value: 3 }],
      takeHighest: false,
      showDice: true,
      damageType: 'MAGIC',
      autoRoll: true,
      label: 'Lantern Wall Damage',
    });
  });

  it('rolls as many dice as were chosen, with a modifier for each', () => {
    const rain = action([damage({
      diceType: 'D20',
      diceCountExpression: 'the Stress marked',
      modifierExpression: '2 x the number of Stress marked',
    })]);

    expect(press(rain, { choice: { amount: 3 } }).roll).toMatchObject({
      dice: [{ type: 'd20', count: 3 }],
      modifiers: [{ label: 'Lantern Wall', value: 6 }],
    });
  });

  it('keeps the highest die when the step says so', () => {
    const flat = roll('FLAT', { damage: { diceType: 'D4' }, aggregation: 'MAX' });

    expect(press(action([flat])).roll).toMatchObject({ takeHighest: true, label: 'Lantern Wall Roll' });
  });

  it('rolls the dice that decide how much clears', () => {
    expect(press(action([clear('STRESS', '1d4')])).roll?.dice).toEqual([{ type: 'd4', count: 1 }]);
  });

  it('never gives a dice pool advantage', () => {
    const flat = roll('FLAT', { damage: { diceType: 'D4' }, aggregation: 'MAX' });

    expect(press(action([flat]), { choice: { advantage: 'advantage' } }).roll?.advantage).toBeUndefined();
  });

  it('is null for a button that rolls nothing', () => {
    expect(press(action([spend('HOPE')])).roll).toBeNull();
  });
});

describe('attack and damage bonuses', () => {
  const stats = {
    attackBonuses: [{ label: 'Keen Edge', value: 2 }],
    damageBonuses: [{ label: 'Bonfire', value: 10 }],
  };
  /** The bonuses added to the first roll of a feature. */
  const bonusesOn = (...actions: FeatureActionResponse[]) => {
    const from = source(actions);
    const [button] = actionGroups(from, sheet(stats))[0].buttons;
    return rollRequest(button, from, sheet(stats))?.modifiers?.slice(1).map(({ label }) => label);
  };
  const hit = action([damage({ diceCount: 2, diceType: 'D8', modifier: 1, damageType: 'MAGIC' })]);
  const extraDie = action([damage({ diceCount: 1, diceType: 'D8' })]);

  it.each([
    { name: 'an attack', actions: [action([roll('ATTACK')])], bonuses: ['Keen Edge'] },
    { name: 'a Spellcast Roll that can damage', actions: [action([roll('SPELLCAST')]), hit], bonuses: ['Keen Edge'] },
    {
      name: 'a trait roll that can damage',
      actions: [action([roll('TRAIT', { trait: 'STRENGTH' })]), hit],
      bonuses: ['Keen Edge'],
    },
    { name: 'a Spellcast Roll that only does something else', actions: [action([roll('SPELLCAST')])], bonuses: [] },
    {
      name: 'a roll whose damage belongs to a later roll',
      actions: [action([roll('SPELLCAST')]), action([roll('SPELLCAST')]), hit],
      bonuses: [],
    },
    { name: 'a roll followed by an extra die only', actions: [action([roll('SPELLCAST')]), extraDie], bonuses: [] },
    { name: 'a reaction roll', actions: [action([roll('REACTION')]), hit], bonuses: [] },
    { name: 'damage', actions: [hit], bonuses: ['Bonfire'] },
  ])('for $name are $bonuses', ({ actions, bonuses }) => {
    expect(bonusesOn(...actions)).toEqual(bonuses);
  });

  it('leave out an extra die, because the damage roll it adds to has them', () => {
    expect(press(extraDie, { stats }).roll?.modifiers).toEqual([]);
  });

  it('are added to untyped damage with a modifier of 0, which marks a whole damage roll', () => {
    const whole = action([damage({ diceCount: 2, diceType: 'D6', modifier: 0 })]);

    expect(press(whole, { stats }).roll?.modifiers).toEqual(stats.damageBonuses);
  });

  it('leave out plain dice pools', () => {
    const pool = action([roll('FLAT', { damage: { diceCount: 1, diceType: 'D6', modifier: 1 } })]);

    expect(press(pool, { stats }).roll?.modifiers).toEqual([{ label: 'Lantern Wall', value: 1 }]);
  });
});

describe('switchUpdate', () => {
  const blaze = action(
    [modify({ target: 'EVASION', operation: 'ADD', value: 1 })],
    { actionType: 'TOGGLE', usesMax: 1 },
  );
  const flip = (on: boolean, card: Partial<ActionSource> = {}) => {
    const from = source(blaze, card);
    return switchUpdate(blaze, actionGroups(from, sheet())[0].switch!, from, on);
  };

  it('spends the use when switching on is what uses it', () => {
    expect(flip(true)).toEqual(state({ used: 1, active: true }));
  });

  it('keeps the use spent when switching off', () => {
    expect(flip(false, { states: [saved({ used: 1, active: true })] })).toEqual(state({ active: false }));
  });
});
