import { describe, expect, it } from 'vitest';
import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { assignDomainCards, extraCardCapNotice } from './domain-card-assignment.utils';

const card = (id: number, level: number): CardData =>
  ({ id, name: `Card ${id}`, description: '', cardType: 'domainCard', metadata: { domainId: 1, level } });

function assignedIds(cards: CardData[], caps: number[]) {
  const result = assignDomainCards(cards, caps);
  return result && [result.endOfLevel.id, result.extras.map(c => c.id), result.bonus.map(c => c.id)];
}

describe('assignDomainCards', () => {
  it('keeps the order picked when it is legal', () => {
    expect(assignedIds([card(1, 5), card(2, 2), card(3, 5)], [4])).toEqual([1, [2], [3]]);
  });

  it('moves the low card into the capped slot when picked in the other order', () => {
    expect(assignedIds([card(1, 2), card(2, 5)], [4])).toEqual([2, [1], []]);
  });

  it('gives the higher extra card the higher cap', () => {
    expect(assignedIds([card(1, 3), card(2, 5), card(3, 8)], [7, 4])).toEqual([3, [2, 1], []]);
  });

  it('is null when too few picks fit the cap', () => {
    expect(assignedIds([card(1, 5), card(2, 5)], [4])).toBeNull();
  });

  it('is null when a grant has no card yet', () => {
    expect(assignedIds([card(1, 1)], [4])).toBeNull();
  });
});

describe('extraCardCapNotice', () => {
  it('says nothing when the caps match the new level', () => {
    expect(extraCardCapNotice([5], 5)).toBeNull();
  });

  it('names the cap of a single extra card', () => {
    expect(extraCardCapNotice([4], 5)).toContain('level 4 at most');
  });

  it('names both caps for two extra cards', () => {
    expect(extraCardCapNotice([5, 4], 5)).toContain('level 5 and level 4 at most');
  });
});
