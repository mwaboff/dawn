import { FeatureActionStepResponse, ResetCadence } from '../../../../shared/models/feature-action-api.model';
import { titleCase } from '../../../../shared/utils/text.utils';
import { formatDamageTypeAbbreviation } from '../../../character-sheet/utils/character-sheet-view.mapper';
import { ActionSheet, ActionSource, SheetUpdate, TrackChange } from '../../models/card-action.model';
import { AmountMeaning } from './amount-text.utils';
import { Pool, isHeld } from './pool.utils';
import {
  ButtonSteps,
  DicePool,
  ResourceStep,
  amountMeaning,
  dicePool,
  isDamageRoll,
  isDualityRoll,
  isPayment,
  isResourceStep,
  knownAmount,
} from './action-steps.utils';

const NOUNS: Readonly<Record<Pool, { readonly one: string; readonly many: string }>> = {
  HOPE: { one: 'Hope', many: 'Hope' },
  STRESS: { one: 'Stress', many: 'Stress' },
  HIT_POINT: { one: 'HP', many: 'HP' },
  ARMOR_SLOT: { one: 'Armor', many: 'Armor' },
  TOKEN: { one: 'token', many: 'tokens' },
  COUNTDOWN_TICK: { one: 'tick', many: 'ticks' },
};

const CADENCE: Readonly<Record<ResetCadence, { readonly per: string; readonly until: string }>> = {
  ANY_REST: { per: 'per rest', until: 'your next rest' },
  LONG_REST: { per: 'per long rest', until: 'your next long rest' },
  SHORT_REST: { per: 'per short rest', until: 'your next short rest' },
  SESSION: { per: 'per session', until: 'your next session' },
  SCENE: { per: 'per scene', until: 'the next scene' },
  GM_TURN: { per: 'per GM turn', until: 'the next GM turn' },
  PERMANENT: { per: 'only', until: '' },
};

function quantity(amount: number | string, pool: Pool): string {
  return `${amount} ${amount === 1 ? NOUNS[pool].one : NOUNS[pool].many}`;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function diceNotation({ type, count, modifier }: DicePool): string {
  const sign = modifier > 0 ? '+' : '';
  return `${count}${type}${modifier ? sign + modifier : ''}`;
}

function resourceVerb(step: ResourceStep): string {
  if (isPayment(step)) return isHeld(step.resource) ? 'Spend' : 'Mark';
  if (!isHeld(step.resource)) return 'Clear';
  return step.resource === 'HOPE' ? 'Gain' : 'Place';
}

/** `amount` is dice when a roll decides it, and null while the player still has to choose. */
function resourceText(step: ResourceStep, amount: number | string | null): string {
  if (amountMeaning(step)?.kind === 'cardTokens') return 'Clear tokens';
  if (step.resource === 'COUNTDOWN_TICK' && !isPayment(step)) return `Start countdown (${amount})`;
  const what = amount === null ? `${NOUNS[step.resource].many}…` : quantity(amount, step.resource);
  return `${resourceVerb(step)} ${what}`;
}

function diceStepText(step: FeatureActionStepResponse, count: number): string {
  const highest = step.aggregation === 'MAX' && count > 1 ? ' (highest)' : '';
  return `Roll ${diceNotation(dicePool(step.damage!, count))}${highest}`;
}

function damageText(step: FeatureActionStepResponse, count: number | null): string {
  const option = step.choiceOption?.replaceAll('_', ' ').toLowerCase();
  const damageName = isDamageRoll(step) ? 'Damage' : 'Bonus damage';
  const name = option ? option.charAt(0).toUpperCase() + option.slice(1) : damageName;
  if (count === null) return `${name}…`;

  const damage = step.damage!;
  const type = damage.damageType ? ` ${formatDamageTypeAbbreviation(damage.damageType).toLowerCase()}` : '';
  return `${name} (${diceNotation(dicePool(damage, count))}${type})`;
}

/** The name of an action or reaction roll. */
function dualityRollText(step: FeatureActionStepResponse): string {
  switch (step.rollType) {
    case 'ATTACK': return 'Attack';
    case 'REACTION': return 'Reaction Roll';
    case 'TRAIT': return `${titleCase(step.trait)} Roll`;
    default: return 'Cast';
  }
}

/** What a button says. Three dots mean it asks for a number. */
export function buttonText([step, next]: ButtonSteps, source: ActionSource, sheet: ActionSheet): string {
  if (isDualityRoll(step)) return dualityRollText(step);

  const amount = knownAmount(step, source, sheet);
  if (isResourceStep(step)) {
    const meaning = amountMeaning(step);
    return resourceText(step, meaning?.kind === 'dice' ? `${meaning.dice.count}${meaning.dice.type}` : amount);
  }
  if (next && isResourceStep(next) && amountMeaning(next)?.kind === 'rollTotal') {
    return resourceText(next, diceNotation(dicePool(step.damage!, amount ?? 1)));
  }
  if (step.stepType === 'DAMAGE') return damageText(step, amount);

  const dice = `${step.damage!.diceType.toLowerCase()}s`;
  if (amount === null) return `Roll ${dice}…`;
  const text = amount > 0 ? diceStepText(step, amount) : `Roll ${dice}`;
  return next && isResourceStep(next) ? `${text} and ${lowerFirst(resourceText(next, amount))}` : text;
}

/** What pressing a button does once the player has chosen `amount`. */
export function confirmText(steps: ButtonSteps, amount: number): string {
  return steps
    .map(step => (isResourceStep(step) ? resourceText(step, amount) : diceStepText(step, amount)))
    .map((text, index) => (index === 0 ? text : lowerFirst(text)))
    .join(' and ');
}

/**
 * What the player has to choose from.
 *
 * @param value the number the printed amount refers to, if the sheet knows it
 * @param has how much the character can spend or clear
 */
export function availableText(
  step: FeatureActionStepResponse,
  meaning: AmountMeaning,
  value: number | null,
  has: number,
): string {
  switch (meaning.kind) {
    case 'trait': {
      const name = `${titleCase(meaning.trait)}${meaning.trait === 'SPELLCAST' ? ' trait' : ''}`;
      return value === null ? `Enter your ${name}` : `Your ${name} is ${value}`;
    }
    case 'domainCards': return `You have ${value} ${meaning.domain} ${value === 1 ? 'card' : 'cards'}`;
    case 'spent': return value === null ? 'Enter the number you chose' : `You just chose ${value}`;
    case 'fear': return 'Enter the amount of Fear';
  }
  if (!isResourceStep(step)) return 'Enter the number of dice';
  if (isHeld(step.resource)) {
    return `You have ${quantity(has, step.resource)}${step.resource === 'HOPE' ? '' : ' on this card'}`;
  }
  return `You have ${has} ${isPayment(step) ? 'free' : 'marked'} ${NOUNS[step.resource].many}`;
}

/** What the card says about the number it asks for, for `AmountPicker`. */
export function amountWording([step]: ButtonSteps): string {
  return step.amountExpression ?? step.damage?.diceCountExpression ?? '';
}

/** What the tokens on the card are, to name their counter. */
export function tokensLabel(source: ActionSource): string {
  const isCountdown = source.actions.some(action => action.steps.some(step => step.resource === 'COUNTDOWN_TICK'));
  return isCountdown ? 'Countdown' : 'Tokens';
}

const TRACKS = [
  { pool: 'HOPE', level: 'hopeMarked', max: 'hopeMax' },
  { pool: 'STRESS', level: 'stressMarked', max: 'stressMax' },
  { pool: 'HIT_POINT', level: 'hitPointMarked', max: 'hitPointMax' },
  { pool: 'ARMOR_SLOT', level: 'armorMarked', max: 'armorMax' },
] as const;

/**
 * What an update changes on the sheet's tracks, which are often scrolled out of sight. Tokens, uses
 * and effects are left out, because the card shows those itself.
 */
export function trackChanges(before: ActionSheet, update: SheetUpdate): TrackChange[] {
  return TRACKS.flatMap(({ pool, level, max }) => {
    const change = (update[level] ?? before[level]) - before[level];
    if (change === 0) return [];
    const now = before[level] + change;
    const amount = quantity(Math.abs(change), pool);
    if (pool === 'HOPE') {
      return change < 0
        ? { did: `Spent ${amount}`, now: `${now} left` }
        : { did: `Gained ${amount}`, now: `You have ${now}` };
    }
    return { did: `${change > 0 ? 'Marked' : 'Cleared'} ${amount}`, now: `${now} of ${before[max]} marked` };
  });
}

export function needsText(amount: number, pool: Pool): string {
  return isHeld(pool) ? `Needs ${quantity(amount, pool)}` : `Needs ${amount} free ${NOUNS[pool].many}`;
}

/** Why there is nothing to gain or clear. */
export function nothingToRestoreText(pool: Pool, tokens: number): string {
  if (pool === 'HOPE') return 'Your Hope is full';
  return isHeld(pool) ? `Already has ${quantity(tokens, 'TOKEN')}` : `No ${NOUNS[pool].many} marked`;
}

export function usesText(max: number, cadence: ResetCadence | undefined): string {
  const times = max === 1 ? 'Once' : `${max} times`;
  return cadence ? `${times} ${CADENCE[cadence].per}` : times;
}

export function usedUpText(cadence: ResetCadence | undefined): string {
  const until = cadence && CADENCE[cadence].until;
  return until ? `Used until ${until}` : 'Already used';
}
