import {
  AdminActionStep,
  AdminFeatureAction,
  StepModifierResponse,
} from '../../../../../../shared/models/feature-action-api.model';
import { CharacterSheetResponse } from '../../../../../create-character/models/character-sheet-api.model';
import { mapToCharacterSheetView } from '../../../../../character-sheet/utils/character-sheet-view.mapper';
import { toActionSheet } from '../../../../../character-sheet-beta/utils/actions/action-sheet.mapper';
import { cardBonuses, experienceStats } from '../../../../../character-sheet-beta/utils/actions/card-bonuses.utils';
import { STAT_LABELS } from '../schema/step-schemas';
import { previewAction } from './action-preview.utils';

const spend: AdminActionStep = { stepType: 'SPEND_RESOURCE', rendersChip: true, resource: 'HOPE', amount: 1, payer: 'SELF' };
const text: AdminActionStep = { stepType: 'NARRATIVE', rendersChip: false, text: 'The wall hums.' };
const stat = (modifier: Partial<StepModifierResponse>, payer: AdminActionStep['payer'] = 'SELF'): AdminActionStep => ({
  stepType: 'MODIFY_STAT', rendersChip: false, payer,
  modifier: { target: 'EVASION', operation: 'ADD', value: 1, ...modifier },
});

function preview(steps: AdminActionStep[], extra: Partial<AdminFeatureAction> = {}, complete = steps.map(() => true)) {
  return previewAction({ actionType: 'ACTIVE', steps, ...extra }, complete);
}

describe('previewAction', () => {
  it('words the buttons as the sheet does', () => {
    const { buttons, steps } = preview([
      spend,
      { stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET', damage: { diceType: 'D8', modifier: 3, damageType: 'MAGIC' } },
      { ...spend, amount: undefined, amountExpression: 'any number' },
    ]);
    expect(buttons.map(button => button.text)).toEqual(['Spend 1 Hope', 'Damage (2d8+3 mag)', 'Spend Hope…']);
    expect(steps).toEqual(['Button: Spend 1 Hope', 'Button: Damage (2d8+3 mag)', 'Button: Spend Hope…']);
  });

  it('marks the options of a choice', () => {
    const option = (choiceOption: string) => ({ ...spend, choiceGroup: 'glow', choiceOption });
    expect(preview([option('low'), option('high')]).buttons.map(button => button.orBefore)).toEqual([false, true]);
  });

  it('says when a step shares the button before it', () => {
    const { steps } = preview([
      { ...spend, resource: 'STRESS', amount: undefined, amountExpression: 'any number of Stress' },
      {
        stepType: 'ROLL', rendersChip: true, roller: 'SELF', rollType: 'FLAT',
        damage: { diceType: 'D6', diceCountExpression: 'equal to the Stress marked' },
      },
    ]);
    expect(steps).toEqual(['Button: Mark Stress…', 'On the button above']);
  });

  it('says why a step has no button', () => {
    expect(preview([text, { ...spend, rendersChip: false }, { ...spend, payer: 'ALLY' }]).steps)
      .toEqual(['No button', 'No button', 'No button: the player doesn\'t do this']);
  });

  it('says when damage counts as extra dice, which a type or a bonus of 0 prevents', () => {
    const damage = (extra: object): AdminActionStep => ({
      stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET', damage: { diceType: 'D6', diceCount: 1, ...extra },
    });
    expect(preview([damage({}), damage({ modifier: 0 }), damage({ damageType: 'MAGIC' })]).steps).toEqual([
      'Button: Bonus damage (1d6), as extra dice for another damage roll. For a roll of its own, choose a damage type or set a bonus of 0.',
      'Button: Damage (1d6)',
      'Button: Damage (1d6 mag)',
    ]);
  });

  it('says so too when the damage shares the button of the cost before it', () => {
    const cost: AdminActionStep = { ...spend, resource: 'TOKEN', amount: undefined, amountExpression: 'any number of tokens' };
    const damage = (extra: object): AdminActionStep => ({
      stepType: 'DAMAGE', rendersChip: true, roller: 'SELF', payer: 'TARGET',
      damage: { diceType: 'D6', diceCountExpression: 'a d6 for each token spent', ...extra },
    });
    expect(preview([cost, damage({})]).steps[1]).toBe(
      'On the button above, as extra dice for another damage roll. For a roll of its own, choose a damage type or set a bonus of 0.',
    );
    expect(preview([cost, damage({ damageType: 'MAGIC' })]).steps[1]).toBe('On the button above');
  });

  it('leaves out a step that is not finished', () => {
    const { buttons, steps } = preview([{ stepType: 'DAMAGE', rendersChip: true, roller: 'SELF' }, spend], {}, [false, true]);
    expect(buttons.map(button => button.text)).toEqual(['Spend 1 Hope']);
    expect(steps).toEqual(['Not finished', 'Button: Spend 1 Hope']);
  });

  it('notes the limit, the switch and the cards it needs', () => {
    expect(preview([spend], {
      actionType: 'TOGGLE', usesMax: 1, resetCadence: 'LONG_REST', synergyGate: { domain: 'Ember', minCount: 3 },
    }).notes).toEqual(['Once per long rest', 'On/off switch', 'Needs 3 Ember cards equipped']);
  });

  it('still shows the buttons while the number of needed cards is missing', () => {
    const { buttons, notes } = preview([spend], { synergyGate: { domain: 'Ember' } as AdminFeatureAction['synergyGate'] });
    expect(buttons.length).toBe(1);
    expect(notes).toEqual(['Needs ? Ember cards equipped']);
  });

  it.each([
    [{}, '+1 to Evasion'],
    [{ value: -2 }, '-2 to Evasion'],
    [{ value: undefined, valueSource: 'HALF_AGILITY' }, 'half of Agility added to Evasion'],
    [{ operation: 'SET', value: 3 }, 'Evasion becomes 3'],
    [{ operation: 'MULTIPLY', value: 2 }, 'Evasion times 2'],
    [{ condition: { stat: 'EQUIPPED_ARMOR', comparator: 'EQ', value: 1 } }, '+1 to Evasion while wearing armor'],
    [{ condition: { stat: 'EQUIPPED_ARMOR', comparator: 'EQ', value: 0 } }, '+1 to Evasion while not wearing armor'],
    [{ condition: { stat: 'EQUIPPED_ARMOR', comparator: 'LT', value: 1 } }, '+1 to Evasion with less than 1 equipped armor'],
    [{ condition: { stat: 'STRESS_UNMARKED', comparator: 'EQ', value: 0 } }, '+1 to Evasion with exactly 0 free Stress'],
    [{ condition: { stat: 'HOPE', comparator: 'GTE', value: 2 } }, '+1 to Evasion with at least 2 Hope'],
  ] as [Partial<StepModifierResponse>, string][])('words the bonus of %o', (modifier, expected) => {
    const { notes, steps } = preview([stat(modifier)], { actionType: 'PASSIVE' });
    expect([notes, steps]).toEqual([[expected], [expected]]);
  });

  it('says when a stat change does nothing on the sheet', () => {
    expect(preview([stat({})]).steps).toEqual(['Not on the sheet: only a switched or always-on effect changes stats']);
    expect(preview([stat({}, 'ALLY')], { actionType: 'PASSIVE' }).steps).toEqual(['Not on the sheet: it isn\'t the player\'s stat']);
  });

  it.each([
    { target: 'ARMOR_MAX' },
    { target: 'GOLD' },
    { target: 'PRIMARY_DAMAGE_ROLL' },
    { target: 'BONUS_DOMAIN_CARD_SELECTIONS' },
    { target: 'BONUS_EXPERIENCE_MODIFIER' },
    { target: 'ATTACK_ROLL', operation: 'SET' },
    { target: 'DAMAGE_ROLL', operation: 'MULTIPLY' },
  ] as Partial<StepModifierResponse>[])('leaves a bonus the sheet does not count to the player: %o', modifier => {
    const { notes, steps } = preview([stat(modifier)], { actionType: 'PASSIVE' });
    expect([notes, steps]).toEqual([[], ['Not on the sheet: players do this themselves']]);
  });

  it('shows advantage as a tag', () => {
    const { notes, steps } = preview([stat({ target: 'ADVANTAGE' })], { actionType: 'TOGGLE' });
    expect(notes).toEqual(['On/off switch', 'Advantage']);
    expect(steps).toEqual(['Shown as a tag']);
  });

  describe('of a one-time choice', () => {
    const benefit = (choiceOption: string | undefined, modifier: Partial<StepModifierResponse>): AdminActionStep =>
      ({ ...stat(modifier), choiceGroup: 'oils', choiceOption, choicePicks: 2 });
    const choice = (...steps: AdminActionStep[]) => preview(steps, { actionType: 'ONE_TIME_CHOICE' });

    it('is one button, and each step says what the sheet offers for it', () => {
      const { buttons, notes, steps } = choice(
        benefit('clear', { target: 'STRESS_MAX' }),
        benefit('thick', { target: 'MAJOR_DAMAGE_THRESHOLD', value: 2 }),
        benefit('thick', { target: 'SEVERE_DAMAGE_THRESHOLD', value: 2 }),
      );
      expect(buttons).toEqual([{ text: 'Choose 2 benefits…', orBefore: false }]);
      expect(notes).toEqual([]);
      expect(steps).toEqual([
        'To choose: +1 Stress slot',
        'To choose: +2 to both damage thresholds',
        'To choose: +2 to both damage thresholds',
      ]);
    });

    it('says when players keep track of what they chose', () => {
      expect(choice(
        benefit('rich', { target: 'GOLD', value: 5 }),
        benefit('wise', { target: 'BONUS_EXPERIENCE_MODIFIER', value: 2 }),
      ).steps).toEqual([
        'To choose: +5 Gold. Not on the sheet: players do this themselves',
        'To choose: +2 to one Experience',
      ]);
    });

    it('says why the sheet does not offer a step', () => {
      expect(choice(
        benefit(undefined, {}),
        benefit('clear', { value: undefined, valueSource: 'PROFICIENCY' }),
        benefit('swift', { operation: 'SET', value: 5 }),
        text,
      ).steps).toEqual([
        'Not offered: under "Choice between steps", name the option it belongs to',
        'Not offered: a one-time choice can only add a set number',
        'Not offered: a one-time choice can only add a set number',
        'No button',
      ]);
    });
  });
});

describe('the preview and the sheet agree', () => {
  const weapon = { id: 10, name: 'Oak Club', trait: 'AGILITY', damage: { diceCount: 1, diceType: 'D8', modifier: 1 } };
  const armor = { id: 20, name: 'Reed Vest', baseScore: 3, baseMajorThreshold: 6, baseSevereThreshold: 13 };

  /** The stats of a character who has the card with this action, and has chosen or switched on what it gives. */
  function statsWith(action: AdminFeatureAction) {
    const raw = {
      level: 1, evasion: 10, proficiency: 2, hitPointMax: 6, stressMax: 6, hopeMax: 6,
      agilityModifier: 2, strengthModifier: 1, finesseModifier: 1, instinctModifier: 1, presenceModifier: 1, knowledgeModifier: 1,
      inventoryWeapons: [{ id: 1, weaponId: 10, equipped: true, slot: 'PRIMARY', weapon }],
      inventoryArmors: [{ id: 2, armorId: 20, equipped: true, armor }],
      experiences: [{ id: 11, description: 'Sailor', modifier: 2 }],
      domainCards: [{ id: 7, name: 'Example', features: [{ id: 1, description: '', actions: [{ ...action, id: 41 }] }] }],
      equippedDomainCardIds: [7],
      featureActionStates: [{ cardId: 7, actionId: 41, used: 0, active: true, chosenOptions: ['gift'], experienceIds: [11] }],
    } as unknown as CharacterSheetResponse;
    const bonuses = cardBonuses(raw);
    const view = mapToCharacterSheetView(raw, bonuses);
    const { attackBonuses, damageBonuses } = toActionSheet(raw, view, bonuses);
    return {
      ...view,
      domainCards: [],
      equippedDomainCards: [],
      attackBonuses,
      damageBonuses,
      experiences: experienceStats(view.experiences, bonuses),
    };
  }

  const kinds = ['PASSIVE', 'TOGGLE', 'ONE_TIME_CHOICE'] as const;
  const operations = ['ADD', 'SET', 'MULTIPLY'] as const;
  const cases = kinds.flatMap(actionType => operations.flatMap(operation =>
    Object.keys(STAT_LABELS).map(target => ({ actionType, operation, target }))));

  it.each(cases)('$actionType, $operation $target', ({ actionType, operation, target }) => {
    const step: AdminActionStep = {
      ...stat({ target, operation, value: 5 }),
      ...(actionType === 'ONE_TIME_CHOICE' && { choiceGroup: 'gifts', choiceOption: 'gift' }),
    };
    const result = preview([step], { actionType }).steps[0];
    const promisesChange = !/^Not offered|Not on the sheet/.test(result) && result !== 'Shown as a tag';

    const changesSheet = JSON.stringify(statsWith({ actionType, steps: [step] })) !== JSON.stringify(statsWith({ actionType, steps: [] }));

    expect(promisesChange).toBe(changesSheet);
  });
});
