import { CardData, CardFeature } from '../../../shared/components/daggerheart-card/daggerheart-card.model';

export type FeatureSlot = 'first' | 'second';

/**
 * Whether an ancestry has a known first and second feature. The API returns features unordered and
 * exposes no position, but an official ancestry's two features are created in printed order, so
 * their ids ascend in that order. Homebrew can attach existing features in any order, so nothing
 * is assumed about it.
 */
export function hasFeatureSlots(ancestry: CardData): boolean {
  const features = ancestry.features ?? [];
  return (
    ancestry.metadata?.['isOfficial'] === true &&
    features.length === 2 &&
    features.every(feature => feature.id !== undefined)
  );
}

/** The ancestry's features with the first one first, or as received when positions are unknown. */
export function orderedFeatures(ancestry: CardData): CardFeature[] {
  const features = ancestry.features ?? [];
  return hasFeatureSlots(ancestry) ? [...features].sort((a, b) => a.id! - b.id!) : features;
}

/** Which position a feature holds on its ancestry, or null when the ancestry has no known positions. */
export function featureSlot(ancestry: CardData, feature: CardFeature): FeatureSlot | null {
  if (!hasFeatureSlots(ancestry)) return null;
  return orderedFeatures(ancestry)[0].id === feature.id ? 'first' : 'second';
}
