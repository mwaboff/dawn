import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { mapToCharacterSheetView } from '../../character-sheet/utils/character-sheet-view.mapper';
import { CharacterSheetView } from '../../character-sheet/models/character-sheet-view.model';
import { FeatureResponse, ModifierResponse } from '../models/character-sheet-api.model';
import { assembleCharacterSheet } from './character-sheet-assembler.utils';

const STARTING_PROFICIENCY = 1;

/**
 * The character as its sheet will show it once created. Feeds the wizard's selections through the
 * sheet's own mapper, so level, equipment and card modifiers are applied by the same code and the
 * review can never disagree with the sheet.
 */
export function previewCharacterSheet(
  selections: Parameters<typeof assembleCharacterSheet>[0],
): CharacterSheetView {
  const { armor, primaryWeapon, secondaryWeapon, subclassCard, ancestryCard, communityCard } = selections;
  const weapons = [primaryWeapon, secondaryWeapon].filter(weapon => weapon !== null);

  return mapToCharacterSheetView({
    ...assembleCharacterSheet(selections),
    id: 0,
    ownerId: 0,
    proficiency: STARTING_PROFICIENCY,
    experienceIds: [],
    experiences: [],
    inventoryItems: [],
    createdAt: '',
    lastModifiedAt: '',
    subclassCards: [withFeatures(subclassCard)],
    ancestryCards: [withFeatures(ancestryCard)],
    communityCards: [withFeatures(communityCard)],
    inventoryWeapons: weapons.map(weapon => ({
      id: weapon.id,
      weaponId: weapon.id,
      equipped: true,
      weapon: withEquipmentModifiers(weapon),
    })),
    inventoryArmors: armor
      ? [{
          id: armor.id,
          armorId: armor.id,
          equipped: true,
          armor: {
            ...withEquipmentModifiers(armor),
            baseScore: armor.metadata?.['baseScore'] as number | undefined,
            baseMajorThreshold: armor.metadata?.['baseMajorThreshold'] as number | undefined,
            baseSevereThreshold: armor.metadata?.['baseSevereThreshold'] as number | undefined,
          },
        }]
      : [],
  });
}

function withFeatures(card: CardData): { id: number; name: string; features?: FeatureResponse[] } {
  return { id: card.id, name: card.name, features: card.metadata?.['features'] as FeatureResponse[] | undefined };
}

/** Weapon and armor cards carry their features' modifiers as one flat list. */
function withEquipmentModifiers(card: CardData): { id: number; name: string; features: FeatureResponse[] } {
  const modifiers = card.metadata?.['modifiers'] as ModifierResponse[] | undefined;
  return { id: card.id, name: card.name, features: [{ description: '', modifiers }] };
}
