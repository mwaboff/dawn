import {
  buildRestrictedCardData, CardData, CardFeature, RESTRICTED_CARD_TITLE, restrictedCardMessage,
} from '../components/daggerheart-card/daggerheart-card.model';
import { FeatureResponse } from '../models/feature-api.model';
import { FEATURE_TYPE_LABELS } from '../models/feature-type.model';
import { parseFeatureTiming } from '../utils/feature-timing.utils';

/** A feature inside the stat block of an adversary or environment. */
export interface StatBlockFeature {
  id?: number;
  name: string;
  description?: string;
  /** The user may see the stat block but not this feature, which then comes without a name or text. */
  restricted?: boolean;
  expansionName?: string;
}

/** When the feature is used (Action, Reaction, Passive) goes in the subtitle. */
export function mapStatBlockFeature(feature: StatBlockFeature): CardFeature {
  if (feature.restricted) {
    return { id: feature.id, name: RESTRICTED_CARD_TITLE, description: restrictedCardMessage(feature.expansionName) };
  }
  const { name, timing } = parseFeatureTiming(feature.name);
  return { id: feature.id, name, description: feature.description ?? '', subtitle: timing };
}

/**
 * Maps a standalone Feature entity to card display data for the admin browse list.
 *
 * HF-01 made `description` part of the Feature find-or-create key, so multiple rows can
 * legitimately share the same `name` (e.g. four `Barrier` variants with different tier
 * text baked into the description). The subtitle (feature type) plus the full description
 * body give an admin enough to tell rows apart at a glance -- unlike weapon/armor cards,
 * there is no separate "tier" field on Feature to surface instead.
 */
export function mapFeatureResponseToCardData(feature: FeatureResponse): CardData {
  if (feature.restricted) {
    return buildRestrictedCardData(feature.id, 'feature', feature.expansionName);
  }

  const costTags = feature.costTags?.length
    ? feature.costTags.map(tag => tag.label.toUpperCase())
    : undefined;

  return {
    id: feature.id,
    name: feature.name,
    description: feature.description ?? '',
    cardType: 'feature',
    subtitle: FEATURE_TYPE_LABELS[feature.featureType] ?? feature.featureType,
    tags: costTags,
    // Cost tags need no label: "1 HOPE" already names its own unit, and a "Cost" label above each
    // of two of them would only repeat itself.
    entityDisplay: costTags ? { stats: costTags.map(tag => ({ value: tag })) } : undefined,
    metadata: { expansionId: feature.expansionId, srd: feature.srd },
  };
}
