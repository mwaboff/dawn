import {
  EntityFormSchema,
  FieldDef,
  FormSection,
} from '../../../../../../shared/components/entity-form/entity-form.types';
import { FeatureStepType } from '../../../../../../shared/models/feature-action-api.model';
import { amountWarning, bonusWarning } from '../utils/amount-warnings.utils';
import { enumField, numberField, options, textField } from './schema-fields';

/** The everyday kinds come first: the ones that make a button, then the stat change. */
export const STEP_KIND_LABELS: Readonly<Record<FeatureStepType, string>> = {
  SPEND_RESOURCE: 'Spend or mark something',
  GAIN_RESOURCE: 'Gain or place something',
  CLEAR_RESOURCE: 'Clear something',
  ROLL: 'Roll dice',
  DAMAGE: 'Deal damage',
  MODIFY_STAT: 'Change a stat',
  NARRATIVE: 'Text only',
  APPLY_CONDITION: 'Give a condition',
  SUMMON: 'Summon something',
  NEGATE_EFFECT: 'Stop an effect or damage',
  RECLASSIFY_OUTCOME: 'Change a result',
  GRANT_SPOTLIGHT: 'Give the spotlight',
  PLAYER_CHOICE: 'Offer a choice',
  CRAFT: 'Craft something',
};

const TRAIT_LABELS = {
  AGILITY: 'Agility',
  STRENGTH: 'Strength',
  FINESSE: 'Finesse',
  INSTINCT: 'Instinct',
  PRESENCE: 'Presence',
  KNOWLEDGE: 'Knowledge',
};
const TRAITS = options(TRAIT_LABELS);

export const STAT_LABELS: Readonly<Record<string, string>> = {
  ...TRAIT_LABELS,
  EVASION: 'Evasion',
  PROFICIENCY: 'Proficiency',
  ARMOR_SCORE: 'Armor Score',
  ARMOR_MAX: 'Armor Slots',
  HIT_POINT_MAX: 'Hit Point slots',
  STRESS_MAX: 'Stress slots',
  HOPE_MAX: 'Hope slots',
  MAJOR_DAMAGE_THRESHOLD: 'Major damage threshold',
  SEVERE_DAMAGE_THRESHOLD: 'Severe damage threshold',
  ATTACK_ROLL: 'Attack rolls',
  DAMAGE_ROLL: 'Damage rolls',
  PRIMARY_DAMAGE_ROLL: 'Primary weapon damage rolls',
  ADVANTAGE: 'Advantage (1) or disadvantage (-1)',
  GOLD: 'Gold',
  BONUS_EXPERIENCE_MODIFIER: 'Experience they choose',
  BONUS_DOMAIN_CARD_SELECTIONS: 'Domain cards they can take',
};

const RESOURCES = {
  HOPE: 'Hope',
  STRESS: 'Stress',
  HIT_POINT: 'Hit Points',
  ARMOR_SLOT: 'Armor Slots',
  TOKEN: 'Tokens on this card',
  COUNTDOWN_TICK: 'Countdown on this card',
};

const ACTORS = options({
  SELF: 'The player',
  TARGET: 'The target',
  ALLY: 'An ally',
  EACH_CREATURE_IN_AREA: 'Everyone in the area',
  GM: 'The GM',
});

type Values = Record<string, unknown>;
type Condition = (value: Values) => boolean;
const always: Condition = () => true;
const isFlat: Condition = v => v['rollType'] === 'FLAT';

const BUTTON: FieldDef = { name: 'rendersChip', label: 'Show a button for this step', kind: 'checkbox', column: 'full' };

function resourceFields(resources: Partial<typeof RESOURCES>): FieldDef[] {
  return [
    enumField('resource', 'What', options(resources), { required: true, emptyLabel: 'Choose one' }),
    enumField('amountKind', 'How much', options({ NUMBER: 'A set number', WORDS: 'It depends' }), { formOnly: true }),
    numberField('amount', 'Number', { required: true, min: 1, showWhen: v => v['amountKind'] === 'NUMBER' }),
    textField('amountExpression', 'Amount in words', {
      required: true,
      column: 'full',
      showWhen: v => v['amountKind'] === 'WORDS',
      warning: amountWarning,
      helpText: 'Such as "any number", "up to 3", "1d4" or "equal to your Agility". Three dots on the button mean it asks the player for the number.',
    }),
    BUTTON,
  ];
}

/** Dice are drawn for a damage step, and for a roll without Duality Dice. */
function diceFields(shown: Condition): FieldDef[] {
  return [
    enumField('diceCountKind', 'How many dice', options({
      PROFICIENCY: 'As many as Proficiency',
      NUMBER: 'A set number',
      WORDS: 'It depends',
    }), { formOnly: true, showWhen: shown }),
    numberField('diceCount', 'Number of dice', {
      path: ['damage', 'diceCount'], required: true, min: 1,
      showWhen: v => shown(v) && v['diceCountKind'] === 'NUMBER',
    }),
    textField('diceCountExpression', 'Number of dice, in words', {
      path: ['damage', 'diceCountExpression'],
      required: true,
      column: 'full',
      showWhen: v => shown(v) && v['diceCountKind'] === 'WORDS',
      warning: amountWarning,
      helpText: 'Such as "equal to the Hope spent" or "equal to your Spellcast trait".',
    }),
    enumField('diceType', 'Kind of dice', options({ D4: 'd4', D6: 'd6', D8: 'd8', D10: 'd10', D12: 'd12', D20: 'd20' }), {
      path: ['damage', 'diceType'], required: true, emptyLabel: 'Choose one', showWhen: shown,
    }),
    enumField('bonusKind', 'Bonus to the total', options({
      NONE: 'None',
      NUMBER: 'A set number',
      WORDS: 'A number for each die',
    }), { formOnly: true, showWhen: shown }),
    numberField('bonus', 'Bonus', {
      path: ['damage', 'modifier'], required: true, showWhen: v => shown(v) && v['bonusKind'] === 'NUMBER',
    }),
    textField('bonusExpression', 'Bonus in words', {
      path: ['damage', 'modifierExpression'],
      required: true,
      column: 'full',
      showWhen: v => shown(v) && v['bonusKind'] === 'WORDS',
      warning: bonusWarning,
      helpText: 'Such as "2 x the tokens spent".',
    }),
    enumField('damageType', 'Damage type', options({
      PHYSICAL: 'Physical',
      MAGIC: 'Magic',
      PHYSICAL_AND_MAGIC: 'Physical or magic, player\'s choice',
    }), { path: ['damage', 'damageType'], emptyLabel: 'Not stated', showWhen: shown }),
    enumField('aggregation', 'Result', options({ MAX: 'Only the highest die' }), {
      emptyLabel: 'All the dice added up', showWhen: shown,
    }),
  ];
}

const ROLL_FIELDS: FieldDef[] = [
  enumField('rollType', 'Kind of roll', options({
    SPELLCAST: 'Spellcast Roll',
    ATTACK: 'Attack with their weapon',
    TRAIT: 'Trait roll',
    REACTION: 'Reaction roll',
    FLAT: 'Plain dice (no Duality)',
  }), { required: true }),
  enumField('trait', 'Trait', TRAITS, {
    required: true, emptyLabel: 'Choose one', showWhen: v => v['rollType'] === 'TRAIT',
  }),
  enumField('reactionTrait', 'Trait', TRAITS, {
    path: ['trait'], emptyLabel: 'Spellcast trait', showWhen: v => v['rollType'] === 'REACTION',
  }),
  numberField('difficulty', 'Difficulty, if the card gives one', { min: 1, showWhen: v => !isFlat(v) }),
  ...diceFields(isFlat),
  BUTTON,
];

const hasStatCondition: Condition = v => !!v['conditionStat'];

const STAT_FIELDS: FieldDef[] = [
  enumField('target', 'Stat', options(STAT_LABELS), {
    path: ['modifier', 'target'], required: true, emptyLabel: 'Choose one',
  }),
  enumField('operation', 'Change', options({ ADD: 'Add', SET: 'Set it to', MULTIPLY: 'Multiply it by' }), {
    path: ['modifier', 'operation'], required: true,
  }),
  enumField('valueSource', 'How much', options({
    HALF_AGILITY: 'Half their Agility, rounded up',
    SPELLCAST_TRAIT: 'Their Spellcast trait',
    PROFICIENCY: 'Their Proficiency',
    STRESS_MARKED: 'Their marked Stress',
  }), { path: ['modifier', 'valueSource'], emptyLabel: 'A set number' }),
  numberField('value', 'Number (a minus takes away)', {
    path: ['modifier', 'value'], required: true, showWhen: v => !v['valueSource'],
  }),
  enumField('conditionStat', 'Only while', options({
    STRESS_UNMARKED: 'Free Stress slots',
    HIT_POINTS_UNMARKED: 'Free Hit Point slots',
    HOPE: 'Hope',
    EQUIPPED_ARMOR: 'Equipped armor (1 yes, 0 no)',
  }), { path: ['modifier', 'condition', 'stat'], emptyLabel: 'Always counts' }),
  enumField('comparator', 'Is', options({
    EQ: 'Exactly',
    NEQ: 'Not',
    LT: 'Less than',
    LTE: 'At most',
    GT: 'More than',
    GTE: 'At least',
  }), {
    path: ['modifier', 'condition', 'comparator'], required: true, emptyLabel: 'Choose one', showWhen: hasStatCondition,
  }),
  numberField('conditionValue', 'This number', {
    path: ['modifier', 'condition', 'value'], required: true, showWhen: hasStatCondition,
  }),
];

const inChoice: Condition = v => !!v['choiceGroup'];

const CHOICE_SECTION: FormSection = {
  title: 'Choice between steps',
  hint: 'Fill this in when players pick one of several steps.',
  collapsed: true,
  fields: [
    textField('choiceGroup', 'Name of the choice', {
      maxLength: 100, column: 'full', helpText: 'Give every step of the choice the same name.',
    }),
    textField('choiceOption', 'This option', {
      maxLength: 100,
      column: 'full',
      showWhen: inChoice,
      helpText: 'Steps with the same option go together. A damage button is named after it.',
    }),
    enumField('picksKind', 'Players pick', options({ NUMBER: 'A set number of options', WORDS: 'It depends' }), {
      formOnly: true, emptyLabel: 'Not stated', showWhen: inChoice,
    }),
    numberField('choicePicks', 'Number of options', {
      required: true, min: 1, showWhen: v => inChoice(v) && v['picksKind'] === 'NUMBER',
    }),
    textField('choicePicksExpression', 'Number of options, in words', {
      required: true, showWhen: v => inChoice(v) && v['picksKind'] === 'WORDS',
    }),
    {
      name: 'choiceAllowRepeats', label: 'The same option can be picked twice', kind: 'checkbox', column: 'full',
      showWhen: inChoice,
    },
  ],
};

const CARD_TEXT: FieldDef = { name: 'text', label: 'The card\'s words for this step', kind: 'textarea', column: 'full' };

function detailsSection(...fields: FieldDef[]): FormSection {
  return {
    title: 'More details',
    hint: 'Mostly a record of what the card says. A step someone else does gets no button.',
    collapsed: true,
    fields: [
      ...fields,
      enumField('range', 'Range', options({
        MELEE: 'Melee',
        VERY_CLOSE: 'Very Close',
        CLOSE: 'Close',
        FAR: 'Far',
        VERY_FAR: 'Very Far',
      }), { emptyLabel: 'Not stated' }),
      { name: 'repeatable', label: 'Can be done more than once per use', kind: 'checkbox', column: 'full' },
      { name: 'isTemporary', label: 'Temporary', kind: 'checkbox', column: 'full' },
    ],
  };
}

const payer = (label: string) => enumField('payer', label, ACTORS, { required: true });
const ROLLER = enumField('roller', 'Who rolls', ACTORS, { required: true });
const REPLACES = textField('substitutesFor', 'Cost it replaces');

function schema(main: FieldDef[], ...details: FieldDef[]): EntityFormSchema {
  return {
    cardType: 'step',
    sections: [{ title: 'Step', fields: main }, CHOICE_SECTION, detailsSection(...details)],
  };
}

/** A kind of step the sheet has nothing to do for: its words are all there is to fill in. */
function textSchema(helpText: string): EntityFormSchema {
  return schema([{ ...CARD_TEXT, required: true, helpText }]);
}

const TEXT_HELP = 'No button. Players read this on the card, so this copy is only for admins.';

export const STEP_SCHEMAS: Readonly<Record<FeatureStepType, EntityFormSchema>> = {
  SPEND_RESOURCE: schema(resourceFields(RESOURCES), payer('Who pays'), REPLACES, CARD_TEXT),
  GAIN_RESOURCE: schema(
    resourceFields({ HOPE: RESOURCES.HOPE, TOKEN: RESOURCES.TOKEN, COUNTDOWN_TICK: RESOURCES.COUNTDOWN_TICK }),
    payer('Who gains it'), REPLACES, CARD_TEXT,
  ),
  CLEAR_RESOURCE: schema(resourceFields(RESOURCES), payer('Who clears it'), REPLACES, CARD_TEXT),
  ROLL: schema(ROLL_FIELDS, ROLLER, CARD_TEXT),
  DAMAGE: schema(
    [...diceFields(always), BUTTON],
    ROLLER,
    payer('Who takes the damage'),
    enumField('damageScale', 'How much they take', options({ FULL: 'All of it', HALF: 'Half of it' }), {
      emptyLabel: 'Not stated',
    }),
    CARD_TEXT,
  ),
  MODIFY_STAT: schema(STAT_FIELDS, payer('Whose stat'), CARD_TEXT),
  APPLY_CONDITION: schema(
    [
      textField('conditionApplied', 'Condition', {
        required: true, maxLength: 50, helpText: 'Such as Hidden or Vulnerable. No button: players keep track of it.',
      }),
    ],
    payer('Who gets it'), CARD_TEXT,
  ),
  CRAFT: schema([], enumField('payer', 'Who crafts it', ACTORS, { emptyLabel: 'Not stated' }), CARD_TEXT),
  NARRATIVE: textSchema(TEXT_HELP),
  SUMMON: textSchema(TEXT_HELP),
  NEGATE_EFFECT: textSchema(TEXT_HELP),
  RECLASSIFY_OUTCOME: textSchema(TEXT_HELP),
  GRANT_SPOTLIGHT: textSchema(TEXT_HELP),
  PLAYER_CHOICE: textSchema(TEXT_HELP),
};

export const MATERIAL_SCHEMA: EntityFormSchema = {
  cardType: 'material',
  sections: [
    {
      title: 'Material',
      fields: [
        textField('text', 'Material', { required: true }),
        numberField('amount', 'How many', { required: true, min: 1 }),
      ],
    },
  ],
};

/** What a new step of each kind starts with. Only part of what it needs. */
export function newStep(stepType: FeatureStepType): object {
  const isRoll = stepType === 'ROLL' || stepType === 'DAMAGE';
  const isResource = stepType === 'SPEND_RESOURCE' || stepType === 'GAIN_RESOURCE' || stepType === 'CLEAR_RESOURCE';
  return {
    stepType,
    rendersChip: isRoll || isResource,
    roller: 'SELF',
    payer: stepType === 'DAMAGE' ? 'TARGET' : 'SELF',
    ...(stepType === 'ROLL' && { rollType: 'SPELLCAST' }),
    ...(stepType === 'MODIFY_STAT' && { modifier: { operation: 'ADD' } }),
    choiceAllowRepeats: true,
  };
}
