import { describe, it, expect } from 'vitest';

import { featureSlot, hasFeatureSlots, orderedFeatures } from './ancestry-feature-slot.utils';
import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';

function ancestry(ids: (number | undefined)[], isOfficial = true): CardData {
  return {
    id: 1,
    name: 'Ancestry',
    description: '',
    cardType: 'ancestry',
    features: ids.map(id => ({ id, name: `Feature ${id}`, description: '' })),
    metadata: { isOfficial },
  };
}

describe('ancestry feature slots', () => {
  it('orders features by id regardless of the order received', () => {
    expect(orderedFeatures(ancestry([8, 7])).map(f => f.id)).toEqual([7, 8]);
  });

  it('names the position of each feature', () => {
    const card = ancestry([8, 7]);
    expect(card.features!.map(f => featureSlot(card, f))).toEqual(['second', 'first']);
  });

  it.each([
    ['homebrew', ancestry([7, 8], false)],
    ['one feature', ancestry([7])],
    ['three features', ancestry([7, 8, 9])],
    ['a feature without an id', ancestry([7, undefined])],
  ])('knows no positions for %s', (_label, card) => {
    expect(hasFeatureSlots(card)).toBe(false);
    expect(featureSlot(card, card.features![0])).toBeNull();
  });
});
