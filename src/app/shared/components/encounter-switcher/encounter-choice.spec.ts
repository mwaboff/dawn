import { describe, expect, it } from 'vitest';

import { EncounterResponse } from '../../models/encounter-api.model';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { groupChoices } from './encounter-choice';

const encounter = (id: number, lastModifiedAt = '') => ({ id, name: `Encounter ${id}`, lastModifiedAt }) as EncounterResponse;
const active = (id: number, encounterId: number) =>
  ({ id, encounterId, encounterName: `Fight of ${encounterId}`, status: 'ACTIVE' }) as EncounterRunResponse;
const ended = (id: number, encounterId: number, endedAt = '') => ({ ...active(id, encounterId), status: 'COMPLETED', endedAt }) as EncounterRunResponse;

/** Such as "inProgress 1#10": encounter 1 with fight 10. */
const summary = (encounters: EncounterResponse[], runs: EncounterRunResponse[], shownRunId: number | null = null) =>
  groupChoices(encounters, runs, shownRunId).map(({ state, choices }) =>
    `${state} ${choices.map(({ encounterId, run }) => (run ? `${encounterId}#${run.id}` : encounterId)).join(' ')}`);

describe('groupChoices', () => {
  it('has every encounter once: in progress, else finished, else ready', () => {
    const runs = [active(13, 1), ended(12, 1), ended(11, 2)];
    expect(summary([encounter(1), encounter(2), encounter(3)], runs)).toEqual(['inProgress 1#13', 'ready 3', 'finished 2#11']);
  });

  it('leaves out groups without an encounter', () => {
    expect(summary([], [])).toEqual([]);
    expect(summary([encounter(1)], [])).toEqual(['ready 1']);
  });

  it('puts first what was changed or ended last, and keeps the order of fights in progress', () => {
    const encounters = [encounter(1, '2026-12-01T10:00'), encounter(2, '2026-12-03T10:00')];
    const runs = [active(20, 5), active(21, 6), ended(30, 7, '2026-12-01T10:00'), ended(31, 8, '2026-12-02T10:00')];
    expect(summary(encounters, runs)).toEqual(['inProgress 5#20 6#21', 'ready 2 1', 'finished 8#31 7#30']);
  });

  it('takes the fight that ended last, also when it was started first', () => {
    expect(summary([], [ended(12, 1, '2026-12-01T10:00'), ended(11, 1, '2026-12-02T10:00')])).toEqual(['finished 1#11']);
  });

  it('takes the fight on screen when an encounter has several like it', () => {
    expect(summary([], [active(12, 1), active(11, 1)], 11)).toEqual(['inProgress 1#11']);
    expect(summary([], [active(12, 1), ended(11, 1)], 11)).toEqual(['inProgress 1#12']);
  });

  it('knows which encounters are the GM\'s own', () => {
    const [group] = groupChoices([encounter(1)], [active(11, 1), active(12, 2)], null);
    expect(group.choices.map(({ name, own }) => [name, own?.id])).toEqual([['Encounter 1', 1], ['Fight of 2', undefined]]);
  });
});
