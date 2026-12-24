import { computed, signal } from '@angular/core';

import { EncounterRunResponse } from '../../models/encounter-run-api.model';

/** An adversary on its way into or out of a fight, or one that didn't get there. */
export interface RosterChange {
  readonly kind: 'add' | 'remove';
  /** The adversary that joins, or the one in the fight that leaves. */
  readonly id: number;
  readonly name: string;
  /** `unknown` means that the server couldn't be reached, so nobody knows whether it happened. */
  readonly state: 'sending' | 'failed' | 'unknown';
  /** Whether the fight, as the server has it, shows that it happened. */
  readonly isDone: (run: EncounterRunResponse) => boolean;
  readonly whenDone?: () => void;
}

export interface RosterProblem {
  readonly change: RosterChange;
  readonly message: string;
}

/**
 * What is being added to a fight or removed from it. These don't show in the fight before the server has
 * them. None is ever sent twice, because a repeated add brings the adversary a second time.
 */
export class RosterChanges {
  private readonly changes = signal<readonly RosterChange[]>([]);
  readonly all = this.changes.asReadonly();

  readonly problems = computed<readonly RosterProblem[]>(() =>
    this.changes().filter(({ state }) => state !== 'sending').map(change => ({ change, message: problemText(change) })));

  find(kind: RosterChange['kind'], id: number): RosterChange | undefined {
    return this.changes().find(change => change.kind === kind && change.id === id);
  }

  /** Takes the place of an earlier change of the same kind to the same one. */
  put(change: RosterChange): void {
    this.changes.update(changes => [...changes.filter(other => !isSame(other, change)), change]);
  }

  setState(kind: RosterChange['kind'], id: number, state: RosterChange['state']): void {
    const change = this.find(kind, id);
    if (change) this.put({ ...change, state });
  }

  drop(change: RosterChange): void {
    this.changes.update(changes => changes.filter(other => !isSame(other, change)));
  }

  clear(): void {
    this.changes.set([]);
  }

  /**
   * Call it with each answer of the server. Returns what has happened by now, and takes it off the list.
   * What nobody knew about, and the server still doesn't show, has not happened.
   */
  settle(run: EncounterRunResponse): readonly RosterChange[] {
    const done = this.changes().filter(change => change.isDone(run));
    this.changes.update(changes => changes
      .filter(change => !done.includes(change))
      .map(change => (change.state === 'unknown' ? { ...change, state: 'failed' } : change)));
    return done;
  }
}

function isSame(a: RosterChange, b: RosterChange): boolean {
  return a.kind === b.kind && a.id === b.id;
}

function problemText({ kind, name, state }: RosterChange): string {
  const done = kind === 'add' ? 'added' : 'removed';
  if (state === 'unknown') return `Couldn't reach the server, so it isn't known whether ${name} was ${done}.`;
  return kind === 'add' ? `${name} was not added.` : `${name} was not removed from the fight.`;
}
