import { describe, expect, it } from 'vitest';

import { EncounterRunAdversaryResponse } from '../models/encounter-run-api.model';
import { fightName, fightStanding } from './fight-name.utils';

const row = (isDefeated: boolean) => ({ isDefeated }) as EncounterRunAdversaryResponse;

describe('what to say about a fight', () => {
  it('names it after its encounter, if the GM may see that', () => {
    expect(fightName({ encounterName: 'Ambush at the Ford' })).toBe('Ambush at the Ford');
    expect(fightName({})).toBe('Unnamed encounter');
  });

  it('counts who is standing', () => {
    expect(fightStanding({ adversaries: [row(false), row(true), row(false)] })).toBe('2 of 3 standing');
    expect(fightStanding({ adversaries: [] })).toBe('No adversaries');
  });
});
