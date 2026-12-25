import { describe, expect, it } from 'vitest';
import { missingLoadoutText } from './loadout.utils';
import { action, sheet, source, spend } from './testing/action-fixtures';

describe('missingLoadoutText', () => {
  const needing = (minCount: number) =>
    source(action([spend('HOPE')], { synergyGate: { domainId: 2, domain: 'Ember', minCount } }));

  it('says what is missing, counting only equipped cards', () => {
    expect(missingLoadoutText(needing(4), sheet())).toBe('Needs 4 Ember cards equipped. You have 2.');
  });

  it('is null when the condition is met or there is none', () => {
    expect(missingLoadoutText(needing(2), sheet())).toBeNull();
    expect(missingLoadoutText(source(action([spend('HOPE')])), sheet())).toBeNull();
  });
});
