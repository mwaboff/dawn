import { describe, expect, it } from 'vitest';
import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { isLegalTradeIn } from './domain-trade.utils';

const card = (domainId: number, level: number): CardData =>
  ({ id: 1, name: 'Card', description: '', cardType: 'domainCard', metadata: { domainId, level } });
const ACCESS = [{ domainId: 1, maxLevel: 5 }, { domainId: 2, maxLevel: 3 }];

describe('isLegalTradeIn', () => {
  it.each<[string, CardData, number | undefined, boolean]>([
    ['the same level', card(1, 4), 4, true],
    ['a lower level', card(1, 1), 4, true],
    ['a higher level', card(1, 5), 4, false],
    ['a level above the domain cap', card(2, 4), 4, false],
    ['no card given up', card(1, 1), undefined, false],
  ])('%s', (_, tradedIn, tradedOutLevel, expected) => {
    expect(isLegalTradeIn(tradedIn, tradedOutLevel, ACCESS)).toBe(expected);
  });
});
