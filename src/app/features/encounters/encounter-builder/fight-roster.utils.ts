import { AdversaryData } from '../../../shared/components/adversary-card/adversary-card.model';
import { AdversaryTypeKey, pointsByRow } from '../../../shared/utils/battle-points.utils';
import { FightCopy, FightRow } from './fight.model';

type Roster = readonly FightCopy[];

let nextCopyId = 0;

export function inFight(roster: Roster): FightCopy[] {
  return roster.filter(copy => copy.removedAt === undefined);
}

export function typeOf(copy: FightCopy): AdversaryTypeKey | undefined {
  return copy.adversary.adversaryType as AdversaryTypeKey | undefined;
}

/** A name or a changed tier: something the GM would have to do again if this copy were lost. */
export function isPersonal(copy: FightCopy): boolean {
  return !!copy.label || copy.tierOverride !== undefined;
}

/** Brings back copies that were taken out, the last one first, before it makes new ones. */
export function addCopies(roster: Roster, adversary: AdversaryData, count: number): FightCopy[] {
  const back = roster
    .filter(copy => copy.adversaryId === adversary.id && copy.removedAt !== undefined)
    .sort((a, b) => b.removedAt! - a.removedAt!)
    .slice(0, count);
  const added = Array.from({ length: count - back.length }, (): FightCopy => ({
    localId: `new-${nextCopyId++}`, adversaryId: adversary.id, adversary,
  }));
  return [...bringBack(roster, copy => back.includes(copy)), ...added];
}

/** Takes the last copies out, and those with a name or a changed tier only when no other is left. */
export function removeCopies(roster: Roster, adversaryId: number, count: number): FightCopy[] {
  const newestFirst = inFight(roster).filter(copy => copy.adversaryId === adversaryId).reverse();
  const leaving = [
    ...newestFirst.filter(copy => !isPersonal(copy)),
    ...newestFirst.filter(isPersonal),
  ].slice(0, count);
  return leaving.reduce((rest, copy) => removeCopy(rest, copy.localId), [...roster]);
}

export function removeCopy(roster: Roster, localId: string): FightCopy[] {
  const removedAt = Math.max(0, ...roster.map(copy => copy.removedAt ?? 0)) + 1;
  return roster.map(copy => (copy.localId === localId ? { ...copy, removedAt } : copy));
}

export function undoRemovals(roster: Roster, adversaryId: number): FightCopy[] {
  return bringBack(roster, copy => copy.adversaryId === adversaryId);
}

export function changeCopy(
  roster: Roster, localId: string, changes: Pick<FightCopy, 'label'> | Pick<FightCopy, 'tierOverride'>,
): FightCopy[] {
  return roster.map(copy => (copy.localId === localId ? { ...copy, ...changes } : copy));
}

/** One row per adversary, in the order they were first added. A row whose copies are all taken out stays. */
export function toFightRows(roster: Roster, partySize: number): FightRow[] {
  const byAdversary = new Map<number, FightCopy[]>();
  for (const copy of roster) {
    byAdversary.set(copy.adversaryId, [...(byAdversary.get(copy.adversaryId) ?? []), copy]);
  }
  const rows: FightRow[] = [...byAdversary.values()].map(copies => ({
    adversary: copies[0].adversary,
    type: typeOf(copies[0]),
    copies: inFight(copies),
    removed: copies.filter(copy => copy.removedAt !== undefined),
  }));

  const known = rows.filter(row => row.type !== undefined);
  const points = pointsByRow(known.map(row => ({ type: row.type!, count: row.copies.length })), partySize);
  known.forEach((row, index) => (row.points = points[index]));
  return rows;
}

/** How many copies + adds: one, or as many Minions as complete a group, which cost no more than one. */
export function stepUp(row: FightRow, partySize: number): number {
  return row.type === 'MINION' ? partySize - (row.copies.length % partySize) : 1;
}

/** How many copies − takes out. The Minions past the last full group go first. */
export function stepDown(row: FightRow, partySize: number): number {
  return row.type === 'MINION' ? Math.min(row.copies.length % partySize || partySize, row.copies.length) : 1;
}

function bringBack(roster: Roster, which: (copy: FightCopy) => boolean): FightCopy[] {
  return roster.map(copy => copy.removedAt !== undefined && which(copy) ? { ...copy, removedAt: undefined } : copy);
}
