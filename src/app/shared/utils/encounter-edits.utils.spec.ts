import { EncounterRunResponse } from '../models/encounter-run-api.model';
import { isEditedSince } from './encounter-edits.utils';

describe('isEditedSince', () => {
  const run = { startedAt: '2026-05-01T10:00:00.5' } as EncounterRunResponse;

  it.each([
    ['2026-05-01T10:00:00', false],
    ['2026-05-01T10:00:00.5', false],
    ['2026-05-01T10:00:00.500001', true],
    ['2026-05-01T10:00:01', true],
    [undefined, false],
  ])('compares an edit at %s with the start', (editedAt, expected) => {
    expect(isEditedSince(run, editedAt)).toBe(expected);
  });
});
