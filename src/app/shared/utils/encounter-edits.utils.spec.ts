import { EncounterResponse } from '../models/encounter-api.model';
import { EncounterRunResponse } from '../models/encounter-run-api.model';
import { isEditedSince } from './encounter-edits.utils';

const two = [{ adversaryId: 4 }, { adversaryId: 9, label: 'Grub' }];
const run = { startedAt: '2026-05-01T10:00:00.5', adversaries: two } as unknown as EncounterRunResponse;
const encounter = (lastModifiedAt: string, adversaries: object[] = two) =>
  ({ lastModifiedAt, adversaries }) as unknown as EncounterResponse;

describe('isEditedSince', () => {
  it('compares the time of the last edit with the start', () => {
    expect(isEditedSince(run, encounter('2026-05-01T10:00:00'))).toBe(false);
    expect(isEditedSince(run, encounter('2026-05-01T10:00:01'))).toBe(true);
  });

  it.each([
    ['one more', [...two, { adversaryId: 4 }]],
    ['one fewer', [two[0]]],
    ['another one', [two[0], { adversaryId: 5, label: 'Grub' }]],
    ['another name', [two[0], { adversaryId: 9 }]],
    ['another tier', [{ adversaryId: 4, tierOverride: 2 }, two[1]]],
  ])('also sees %s, though the time has not moved', (_, adversaries) => {
    expect(isEditedSince(run, encounter('2026-05-01T09:00:00', adversaries))).toBe(true);
  });

  it('does not mind the order', () => {
    expect(isEditedSince(run, encounter('2026-05-01T09:00:00', [two[1], two[0]]))).toBe(false);
  });
});
