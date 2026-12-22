import { describe, it, expect } from 'vitest';

import { stepsInvalidatedBy } from './step-dependencies.utils';

describe('stepsInvalidatedBy', () => {
  it('follows dependencies of dependencies from the class step', () => {
    expect(stepsInvalidatedBy('class').sort()).toEqual([
      'ancestry', 'bonuses', 'community', 'companion', 'domain-cards', 'martial-stances', 'subclass',
    ]);
  });

  it('leaves ancestry and community alone when the subclass changes', () => {
    expect(stepsInvalidatedBy('subclass').sort()).toEqual([
      'bonuses', 'companion', 'domain-cards', 'martial-stances',
    ]);
  });

  it.each(['ancestry', 'community', 'experiences', 'domain-cards'] as const)(
    'invalidates only the bonus allocation when %s changes',
    step => {
      expect(stepsInvalidatedBy(step)).toEqual(['bonuses']);
    },
  );

  it('invalidates nothing when traits change', () => {
    expect(stepsInvalidatedBy('traits')).toEqual([]);
  });
});
