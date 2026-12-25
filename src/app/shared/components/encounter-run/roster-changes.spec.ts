import { describe, expect, it } from 'vitest';

import { buildRun, buildRunAdversary } from '../../testing/build-fight';
import { RosterChanges } from './roster-changes';

const run = (...ids: number[]) => buildRun({ adversaries: ids.map(id => buildRunAdversary({ id, adversaryId: 10 })) });

describe('RosterChanges', () => {
  it('gives a newcomer to the add that was answered, not to an earlier one of the same adversary that failed', () => {
    const changes = new RosterChanges();
    const send = () => {
      const key = changes.start({ kind: 'add', id: 10, name: 'Wolf', count: 1 });
      changes.update(key, { before: new Set([1]) });
      return key;
    };
    const failed = send();
    changes.update(failed, { state: 'failed' });
    const second = send();

    expect(changes.settle(run(1, 2), second).map(({ change, brought }) => [change.key, brought])).toEqual([[second, [2]]]);
    // Nor does a later answer give it to the one that failed.
    expect(changes.settle(run(1, 2))).toEqual([]);
    expect(changes.find(failed)?.state).toBe('failed');
  });
});
