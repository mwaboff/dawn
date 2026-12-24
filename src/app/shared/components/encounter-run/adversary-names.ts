import { EncounterRunAdversaryResponse } from '../../models/encounter-run-api.model';

/** The GM's own name for it, or the one of its stat block. */
export function adversaryName(row: EncounterRunAdversaryResponse): string {
  return row.label ?? row.adversary?.name ?? 'Adversary';
}

/** Adversaries that share a row of the roster: all Minions of one kind. Everyone else has a row alone. */
export interface AdversaryGroup {
  /** Copies are numbered. */
  readonly name: string;
  readonly creatures: readonly EncounterRunAdversaryResponse[];
  readonly isMinions: boolean;
}

/** In the order of the encounter. */
export function groupAdversaries(adversaries: readonly EncounterRunAdversaryResponse[]): AdversaryGroup[] {
  const groups = new Map<string, EncounterRunAdversaryResponse[]>();
  for (const row of [...adversaries].sort((a, b) => a.displayOrder - b.displayOrder)) {
    const key = isMinion(row) ? [row.adversaryId, row.tierOverride, row.label].join('|') : `${row.id}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  const rows = [...groups.values()];
  const names = rows.map(([first]) => adversaryName(first));
  return rows.map((creatures, index) => {
    const name = names[index];
    const isCopied = names.filter(other => other === name).length > 1;
    const number = names.slice(0, index + 1).filter(other => other === name).length;
    return { name: isCopied ? `${name} ${number}` : name, creatures, isMinions: isMinion(creatures[0]) };
  });
}

/** For a message about one of them: "Skeleton Archer 2", or "Giant Rat #3" for a Minion among others. */
export function nameInFight(adversaries: readonly EncounterRunAdversaryResponse[], id: number): string {
  for (const { name, creatures } of groupAdversaries(adversaries)) {
    const index = creatures.findIndex(row => row.id === id);
    if (index >= 0) return creatures.length > 1 ? `${name} #${index + 1}` : name;
  }
  return 'Adversary';
}

/**
 * Which numbers move when this one leaves, such as "Wolf 2 and 3 then become 1 and 2." Empty if no name of
 * another row changes.
 */
export function renamedText(adversaries: readonly EncounterRunAdversaryResponse[], leavingId: number): string {
  const namesAfter = new Map(groupAdversaries(adversaries.filter(({ id }) => id !== leavingId))
    .map(({ name, creatures }) => [creatures[0].id, name]));
  const renamed = groupAdversaries(adversaries).flatMap(({ name, creatures }) => {
    const after = namesAfter.get(creatures[0].id);
    return after && after !== name ? [{ base: adversaryName(creatures[0]), before: name, after }] : [];
  });
  if (renamed.length === 0) return '';

  const [{ base }] = renamed;
  // The number alone, but the whole name for the last of its kind, which has none.
  const short = (name: string) => (name === base ? name : name.slice(base.length + 1));
  const become = renamed.length === 1 ? 'becomes' : 'become';
  return `${base} ${listed(renamed.map(({ before }) => short(before)))} then ${become} ${listed(renamed.map(({ after }) => short(after)))}.`;
}

/** "2", "2 and 3", "2, 3 and 4". */
function listed(words: readonly string[]): string {
  return words.length < 2 ? words.join() : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

function isMinion(row: EncounterRunAdversaryResponse): boolean {
  return row.adversary?.adversaryType === 'MINION';
}
