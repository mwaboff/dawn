import { PartyNumbers } from './party-numbers';

/**
 * How long a card says what changed. A GM usually looks over after finishing what they were saying,
 * which takes longer than the highlight of a few seconds. Changes within this time of each other read
 * as one, from the first value to the last.
 */
export const CHANGE_SHOWN_MS = 30_000;

export interface RecentChange {
  readonly before: PartyNumbers;
  readonly latest: PartyNumbers;
  /** When the last change arrived, in milliseconds since 1970. */
  readonly at: number;
}

/** Takes in the numbers of a newly loaded sheet. The first ones are no change. */
export function followChange(previous: RecentChange | null, latest: PartyNumbers, now: number): RecentChange {
  if (!previous) return { before: latest, latest, at: 0 };
  // A save that changes nothing moves the sheet's date too, so only the values count.
  if (differences(previous.latest, latest).length === 0) return previous;
  const isShown = now - previous.at < CHANGE_SHOWN_MS;
  return { before: isShown ? previous.before : previous.latest, latest, at: now };
}

/** "HP 3 left, was 5". With several values, only what they were: the new ones are on the card. */
export function changeText(change: RecentChange | null, now: number): string {
  if (!change || now - change.at >= CHANGE_SHOWN_MS) return '';
  const { before, latest } = change;
  // A level up moves many numbers at once, and says why.
  if (before.level !== latest.level) return `Level ${latest.level}, was ${before.level}`;

  const changed = differences(before, latest);
  if (changed.length === 1) return changed[0].alone;
  const listed = changed.slice(0, 2).map(difference => difference.was).join(', ');
  return changed.length > 2 ? `${listed}, +${changed.length - 2}` : listed;
}

interface Difference {
  /** For when it is the only one. */
  readonly alone: string;
  /** For a list. */
  readonly was: string;
}

function differences(before: PartyNumbers, latest: PartyNumbers): Difference[] {
  const counted = (name: string, key: 'hpLeft' | 'stressLeft' | 'armorLeft') =>
    before[key] === latest[key] ? [] : [{ alone: `${name} ${latest[key]} left, was ${before[key]}`, was: `${name} was ${before[key]}` }];
  const plain = (name: string, key: 'level' | 'hope' | 'evasion') =>
    before[key] === latest[key] ? [] : [{ alone: `${name} ${latest[key]}, was ${before[key]}`, was: `${name} was ${before[key]}` }];
  const thresholds = before.thresholds === latest.thresholds ? [] : [{
    alone: `Thresholds ${latest.thresholds ?? 'unknown'}, was ${before.thresholds ?? 'unknown'}`,
    was: `Thresholds were ${before.thresholds ?? 'unknown'}`,
  }];
  return [
    ...counted('HP', 'hpLeft'),
    ...counted('Stress', 'stressLeft'),
    ...counted('Armor', 'armorLeft'),
    ...plain('Hope', 'hope'),
    ...plain('Evasion', 'evasion'),
    ...thresholds,
    ...plain('Level', 'level'),
  ];
}
