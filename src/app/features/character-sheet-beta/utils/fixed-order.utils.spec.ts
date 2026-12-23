import { describe, expect, it } from 'vitest';
import { CharacterSheetView, DomainCardSummary } from '../../character-sheet/models/character-sheet-view.model';
import { inFixedOrder } from './fixed-order.utils';

const card = (id: number, name: string, level?: number) => ({ id, name, level, features: [] }) as DomainCardSummary;
const viewOf = (parts: Partial<CharacterSheetView>) =>
  inFixedOrder({ equippedDomainCards: [], vaultDomainCards: [], experiences: [], ...parts } as CharacterSheetView);

describe('inFixedOrder', () => {
  const cards = [card(4, 'Tidewall', 2), card(9, 'Locked'), card(2, 'Lantern Wall', 10), card(7, 'Ember Step', 2), card(3, 'Locked')];

  it.each(['equippedDomainCards', 'vaultDomainCards'] as const)(
    'sorts %s by level, then name, with restricted cards last',
    list => {
      expect(viewOf({ [list]: cards })[list].map(({ id }) => id)).toEqual([7, 4, 2, 3, 9]);
      expect(viewOf({ [list]: [...cards].reverse() })[list].map(({ id }) => id)).toEqual([7, 4, 2, 3, 9]);
    },
  );

  it('sorts Experiences by when they were gained', () => {
    const experiences = [
      { id: 12, description: 'Night Watch', modifier: 2 },
      { id: 9, description: 'Sailor', modifier: 2 },
    ];

    expect(viewOf({ experiences }).experiences.map(({ description }) => description)).toEqual(['Sailor', 'Night Watch']);
  });
});
