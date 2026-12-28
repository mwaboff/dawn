import { JournalAudience, JournalPlayer } from '../../../models/journal-api.model';

export const GM_ONLY: JournalAudience = { kind: 'GM' };
/** On a part it means everyone who has its page. */
export const EVERYONE: JournalAudience = { kind: 'ALL' };

/** An audience of these users, or of nobody but the GM if there are none. */
export function onlyFor(userIds: readonly number[]): JournalAudience {
  return userIds.length > 0 ? { kind: 'SOME', userIds: [...userIds] } : GM_ONLY;
}

export function isFor(audience: JournalAudience, userId: number): boolean {
  return audience.kind === 'ALL' || (audience.kind === 'SOME' && audience.userIds.includes(userId));
}

/** An audience of those who are in both. */
export function forBoth(one: JournalAudience, other: JournalAudience): JournalAudience {
  if (one.kind === 'SOME') return onlyFor(one.userIds.filter(id => isFor(other, id)));
  return one.kind === 'ALL' ? other : GM_ONLY;
}

export function isSameAudience(one: JournalAudience, other: JournalAudience): boolean {
  if (one.kind !== 'SOME' || other.kind !== 'SOME') return one.kind === other.kind;
  return one.userIds.length === other.userIds.length && one.userIds.every(id => other.userIds.includes(id));
}

export function playersIn(audience: JournalAudience, players: readonly JournalPlayer[]): number[] {
  return players.map(({ userId }) => userId).filter(id => isFor(audience, id));
}

/**
 * Who a thing is for once one more player is ticked, or one less.
 *
 * @param stored who it is for by itself. Whoever is named there and is no player, because they run the campaign
 *   by now, stays named
 * @param readers who sees it, and so is ticked
 */
export function withToggled(stored: JournalAudience, readers: JournalAudience, players: readonly JournalPlayer[], userId: number): JournalAudience {
  const others = stored.kind === 'SOME' ? stored.userIds.filter(id => !players.some(player => player.userId === id)) : [];
  const ticked = playersIn(readers, players);
  const next = ticked.includes(userId) ? ticked.filter(id => id !== userId) : [...ticked, userId];
  return onlyFor([...next, ...others]);
}

/** Which players see a thing that they didn't see before, and which don't see it any more. */
export function compareReaders(before: JournalAudience, now: JournalAudience, players: readonly JournalPlayer[]): { gained: JournalAudience; lost: JournalAudience } {
  const [saw, see] = [playersIn(before, players), playersIn(now, players)];
  const isNowForAll = now.kind === 'ALL' && before.kind !== 'ALL';
  const isNowForNone = see.length === 0 && now.kind !== 'ALL' && (saw.length > 0 || before.kind === 'ALL');
  return {
    gained: isNowForAll ? EVERYONE : onlyFor(see.filter(id => !saw.includes(id))),
    lost: isNowForNone ? EVERYONE : onlyFor(saw.filter(id => !see.includes(id))),
  };
}
