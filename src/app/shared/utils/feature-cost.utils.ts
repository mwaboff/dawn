export type CostResource = 'fear' | 'stress' | 'hitPoints';

/** What the GM pays to use a feature of an adversary or an environment. */
export interface FeatureCost {
  readonly resource: CostResource;
  readonly amount: number;
  /** The GM decides how often to pay it, as in "mark any number of Stress". The amount is then that of one time. */
  readonly isRepeatable?: boolean;
  /** Paying it puts the adversary itself in the spotlight. */
  readonly spotlightsOwner?: boolean;
}

const RESOURCES: Record<string, CostResource> = { fear: 'fear', fears: 'fear', stress: 'stress', hp: 'hitPoints', 'hit point': 'hitPoints', 'hit points': 'hitPoints' };
const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3 };

const COST = /\b(?:spend|mark) (?:(an?|one|two|three|\d+|(?:an? |any |up to )[\w ]*?(?:number of|amount of|\d+)) )?(fears?|stress|hp|hit points?)\b(?! as usual)/gi;
/**
 * What comes before a cost that the GM pays: nothing, or "you". Anyone else named there pays it instead, such
 * as "the target must mark a Stress".
 */
const GM_BEFORE = /(?:^|[,:;] )(?:and |or |then )?$|(?<!\bwhen )\byou (?:gain a fear and )?(?:(?:can|may|must) )?(?:also |instead )?$/i;
/** A second way to pay, as in "Spend a handful of gold (or a Fear)". */
const OR_FEAR = /^spend [^(]*\(or (an?|\d+) fear\)/i;
const BULLET = /^\s*[•–-]\s+/;
/** A cost paid once for each PC, as in "Spend a Fear per PC in the party". */
const FOR_EACH_PC = /^ (?:per|for each) PC\b/i;
/** The second half of a cost, as in "Spend a Fear and mark a Stress to". */
const JOINED_BEFORE = /\b(?:spend|mark) (?:an?|\d+) (?:fears?|stress|hp|hit points?) (?:and|or) $/i;

/**
 * Reads the costs from the words of a feature. Its cost tags are no help: many features have none, and several
 * tags name what a player character pays.
 *
 * @param owner the adversary that has the feature, by the name in its stat block
 */
export function featureCosts({ name, description }: { name: string; description: string }, owner = ''): FeatureCost[] {
  const costs: FeatureCost[] = [];
  for (const words of description.replace(/[*_]/g, '').split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = words.replace(BULLET, '').replace(OR_FEAR, 'Spend $1 Fear');
    if (paysForSpotlight(sentence)) continue;
    for (const match of sentence.matchAll(COST)) {
      const before = sentence.slice(0, match.index);
      const after = sentence.slice(match.index + match[0].length);
      if (!isPaidByGm(before, after)) continue;

      // A Group Attack costs a Fear on top of the one for the spotlight, which stays a press of its own.
      const spotlightsOwner = !/^Group Attack\b/.test(name) && spotlights(after, owner);
      const cost = {
        ...costOf(match[1]?.toLowerCase() ?? 'a', RESOURCES[match[2].toLowerCase()]),
        ...(FOR_EACH_PC.test(after) && { isRepeatable: true }),
        ...(spotlightsOwner && { spotlightsOwner }),
      };
      if (!costs.some(({ resource, amount }) => resource === cost.resource && amount === cost.amount)) costs.push(cost);
    }
  }
  return costs;
}

/** Some adversaries always cost a Fear to spotlight, also as the first in a GM turn. */
export function alwaysCostsFear(descriptions: readonly string[]): boolean {
  return descriptions.some(paysForSpotlight);
}

function paysForSpotlight(text: string): boolean {
  return /\byou must spend a fear to spotlight\b/i.test(text);
}

/** Whether the words after a cost spotlight this adversary, by all of its name or the end of it, and not only its allies. */
function spotlights(after: string, owner: string): boolean {
  if (/\bspotlight them again\b/.test(after)) return true;
  const named = /\bspotlight (?:the |all )?([A-Z][\w'’-]*(?: [A-Z][\w'’-]*)*)/.exec(after)?.[1];
  return named !== undefined && ` ${singular(owner)}`.endsWith(` ${singular(named)}`);
}

function singular(name: string): string {
  return name.toLowerCase().replace(/s$/, '');
}

function isPaidByGm(before: string, after: string): boolean {
  if (before.trim() === '' || JOINED_BEFORE.test(before)) return true;
  const isForSomething = /^ (?:to|equal to|and (?:spend|mark))\b/i.test(after);
  // Without "to", it can be what happens to a target: "take 2d6 damage, mark a Stress, and are Vulnerable".
  return /\byou [^,]*$/i.test(before) ? GM_BEFORE.test(before) : isForSomething && (GM_BEFORE.test(before) || /\bor $/i.test(before));
}

function costOf(words: string, resource: CostResource): FeatureCost {
  const amount = NUMBERS[words] ?? Number(words);
  return Number.isNaN(amount) ? { resource, amount: 1, isRepeatable: true } : { resource, amount };
}

const NAMES: Record<CostResource, string> = { fear: 'Fear', stress: 'Stress', hitPoints: 'HP' };

/** Such as "2 Fear". */
export function costText({ resource, amount }: FeatureCost): string {
  return `${amount} ${NAMES[resource]}`;
}
