import { computed, signal } from '@angular/core';

import { EncounterRunResponse } from '../../models/encounter-run-api.model';

/** An adversary on its way into or out of a fight, or one that didn't get there. */
export interface RosterChange {
  readonly key: number;
  readonly kind: 'add' | 'remove';
  /** The adversary that joins, or the one in the fight that leaves. */
  readonly id: number;
  readonly name: string;
  /** How many it is about: one press of "Add" can bring a group of Minions. */
  readonly count: number;
  /** `unknown` means that the server couldn't be reached, so nobody knows whether it happened. */
  readonly state: 'sending' | 'failed' | 'unknown';
  /** For an add that has been sent: who was in the fight already, and so is not who it brought. */
  readonly before?: ReadonlySet<number>;
  readonly actsNow?: boolean;
}

/** What has happened, with who came in for an add. */
export interface DoneChange {
  readonly change: RosterChange;
  readonly brought: readonly number[];
}

/** Those that didn't happen, one line for each adversary. */
export interface RosterProblem {
  readonly id: string;
  readonly keys: readonly number[];
  readonly message: string;
  readonly isUnknown: boolean;
}

/**
 * What is being added to a fight or removed from it. These don't show in the fight before the server has
 * them. None is ever sent twice, because a repeated add brings the adversary a second time.
 */
export class RosterChanges {
  private readonly changes = signal<readonly RosterChange[]>([]);
  readonly all = this.changes.asReadonly();
  private lastKey = 0;

  readonly problems = computed<readonly RosterProblem[]>(() => {
    const alike = new Map<string, RosterChange[]>();
    for (const change of this.changes()) {
      if (change.state === 'sending') continue;
      const id = `${change.kind}-${change.id}-${change.state}`;
      alike.set(id, [...(alike.get(id) ?? []), change]);
    }
    return [...alike].map(([id, changes]) => ({
      id,
      keys: changes.map(({ key }) => key),
      message: problemText(changes),
      isUnknown: changes[0].state === 'unknown',
    }));
  });

  find(key: number): RosterChange | undefined {
    return this.changes().find(change => change.key === key);
  }

  isRemoving(instanceId: number): boolean {
    return this.changes().some(({ kind, id, state }) => kind === 'remove' && id === instanceId && state === 'sending');
  }

  /** Whether the GM has asked for this one to leave, however that went. */
  wasRemoved(instanceId: number): boolean {
    return this.changes().some(({ kind, id }) => kind === 'remove' && id === instanceId);
  }

  /** @returns the key of the new change */
  start(change: Pick<RosterChange, 'kind' | 'id' | 'name' | 'count' | 'actsNow'>): number {
    const key = ++this.lastKey;
    // A second try to remove takes the place of the first. Every press of "Add" counts.
    this.changes.update(changes => [
      ...changes.filter(other => change.kind === 'add' || other.kind !== 'remove' || other.id !== change.id),
      { ...change, key, state: 'sending' },
    ]);
    return key;
  }

  update(key: number, values: Partial<Pick<RosterChange, 'state' | 'before'>>): void {
    this.changes.update(changes => changes.map(change => (change.key === key ? { ...change, ...values } : change)));
  }

  drop(keys: readonly number[]): void {
    this.changes.update(changes => changes.filter(({ key }) => !keys.includes(key)));
  }

  clear(): void {
    this.changes.set([]);
  }

  /**
   * Call it with each answer of the server. Returns what has happened by now, and takes it off the list.
   * What nobody knew about, and the server still doesn't show, has not happened.
   *
   * @param answered the change that this is the answer to, which has the first claim on who is new
   */
  settle(run: EncounterRunResponse, answered?: number): readonly DoneChange[] {
    const taken = new Set<number>();
    const done: DoneChange[] = [];
    for (const change of [...this.changes()].sort((a, b) => Number(b.key === answered) - Number(a.key === answered))) {
      const brought = broughtBy(change, run, taken);
      if (!brought) continue;
      brought.forEach(id => taken.add(id));
      done.push({ change, brought });
    }

    this.changes.update(changes => changes
      .filter(change => !done.some(each => each.change.key === change.key))
      .map(change => ({
        ...change,
        state: change.state === 'unknown' ? 'failed' : change.state,
        // Nor may a later answer count them for another add.
        before: change.before && new Set([...change.before, ...taken]),
      })));
    return done;
  }
}

/** Null if the fight doesn't show that it happened. */
function broughtBy(change: RosterChange, run: EncounterRunResponse, taken: ReadonlySet<number>): readonly number[] | null {
  if (change.kind === 'remove') return run.adversaries.some(({ id }) => id === change.id) ? null : [];

  const { before } = change;
  if (!before) return null;
  const brought = run.adversaries
    .filter(row => row.adversaryId === change.id && !before.has(row.id) && !taken.has(row.id))
    .map(({ id }) => id);
  return brought.length >= change.count ? brought.slice(0, change.count) : null;
}

function problemText(changes: readonly RosterChange[]): string {
  const [{ kind, name, state }] = changes;
  const count = changes.reduce((sum, change) => sum + change.count, 0);
  const who = count > 1 ? `${count} × ${name}` : name;
  const happened = `${count > 1 ? 'were' : 'was'} ${kind === 'add' ? 'added' : 'removed'}`;
  if (state === 'unknown') return `Couldn't reach the server, so it isn't known whether ${who} ${happened}.`;
  return kind === 'add' ? `${who} ${count > 1 ? 'were' : 'was'} not added.` : `${who} was not removed from the fight.`;
}
