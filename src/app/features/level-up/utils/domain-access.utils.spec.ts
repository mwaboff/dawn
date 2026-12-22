import { describe, expect, it } from 'vitest';
import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import {
  accessibleCardLevels, domainCardFacts, effectiveDomainAccess, isCardWithinAccess, multiclassDomainLevelCap, selectableDomainCards,
} from './domain-access.utils';

const card = (id: number, domainId: number, level: number): CardData =>
  ({ id, name: `Card ${id}`, description: '', cardType: 'domainCard', metadata: { domainId, level } });
const ACCESS = [{ domainId: 1, maxLevel: 5 }, { domainId: 2, maxLevel: 3 }];

describe('multiclassDomainLevelCap', () => {
  it.each([[5, 3], [6, 3], [7, 4], [10, 5]])('level %i allows level %i', (level, cap) => {
    expect(multiclassDomainLevelCap(level)).toBe(cap);
  });
});

describe('effectiveDomainAccess', () => {
  const options = { domainAccess: ACCESS, nextLevel: 5 };

  it('is unchanged without a multiclass', () => {
    expect(effectiveDomainAccess(options, [{ type: 'GAIN_HP' }])).toEqual(ACCESS);
  });

  it('is unchanged until the multiclass domain is chosen', () => {
    expect(effectiveDomainAccess(options, [{ type: 'MULTICLASS', subclassCardId: 9 }])).toEqual(ACCESS);
  });

  it('adds the chosen multiclass domain at half level', () => {
    expect(effectiveDomainAccess(options, [{ type: 'MULTICLASS', subclassCardId: 9, multiclassDomainId: 7 }]))
      .toEqual([...ACCESS, { domainId: 7, maxLevel: 3 }]);
  });
});

describe('isCardWithinAccess', () => {
  it.each([
    [card(1, 1, 5), true],
    [card(1, 1, 6), false],
    [card(1, 2, 3), true],
    [card(1, 2, 4), false],
    [card(1, 9, 1), false],
  ])('checks the card against its own domain', (c, expected) => {
    expect(isCardWithinAccess(c, ACCESS)).toBe(expected);
  });
});

describe('selectableDomainCards', () => {
  it('leaves out owned and out-of-reach cards but keeps locked ones visible', () => {
    const locked: CardData = { id: 4, name: '', description: '', cardType: 'domainCard', restricted: true };
    const result = selectableDomainCards([card(1, 1, 1), card(2, 1, 1), card(3, 2, 5), locked], ACCESS, [2]);
    expect(result.map(c => c.id)).toEqual([1, 4]);
  });
});

describe('accessibleCardLevels', () => {
  it('covers the highest cap of any domain', () => {
    expect(accessibleCardLevels(ACCESS)).toEqual([1, 2, 3, 4, 5]);
  });

  it('is empty without domains', () => {
    expect(accessibleCardLevels([])).toEqual([]);
  });
});

describe('domainCardFacts', () => {
  it.each<[string | undefined, number | undefined, string]>([
    ['Bone', 2, 'Bone, level 2'],
    [undefined, 2, 'Level 2'],
    ['Bone', undefined, 'Bone'],
    [undefined, undefined, ''],
  ])('%s and %s', (domain, level, expected) => {
    expect(domainCardFacts(domain, level)).toBe(expected);
  });
});
