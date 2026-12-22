import { buildRestrictedCardData, CardData, CardFeature } from '../components/daggerheart-card/daggerheart-card.model';
import { AncestryCardResponse, AncestryFeatureResponse } from '../models/ancestry-api.model';

function mapFeature(feature: AncestryFeatureResponse): CardFeature {
  return {
    id: feature.id,
    name: feature.name,
    description: feature.description,
    subtitle: 'Ancestry Feature',
    tags: feature.costTags?.length
      ? feature.costTags.map(tag => tag.label.toUpperCase())
      : undefined,
  };
}

export function mapAncestryResponseToCardData(response: AncestryCardResponse): CardData {
  if (response.restricted) {
    return buildRestrictedCardData(response.id, 'ancestry', response.expansionName);
  }

  const features: CardFeature[] = (response.features ?? []).map(mapFeature);

  return {
    id: response.id,
    name: response.name,
    description: response.description,
    cardType: 'ancestry',
    features: features.length > 0 ? features : undefined,
    metadata: {
      expansionId: response.expansionId,
      srd: response.srd,
      isOfficial: response.isOfficial,
      features: response.features ?? [],
    },
  };
}
