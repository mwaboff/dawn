import { DisplayStat, ModifierSource } from '../models/character-sheet-view.model';
import { AncestryCardResponse, CharacterSheetResponse, FeatureResponse, ModifierResponse } from '../../create-character/models/character-sheet-api.model';

export interface SourcedModifier {
  target: string;
  operation: 'SET' | 'MULTIPLY' | 'ADD';
  value: number;
  sourceName: string;
}

export function applyModifiers(
  baseValue: number,
  modifiers: readonly SourcedModifier[],
  target: string,
): DisplayStat {
  const relevant = modifiers.filter(m => m.target === target);

  if (relevant.length === 0) {
    return { base: baseValue, modified: baseValue, hasModifier: false, modifierSources: [] };
  }

  let result = baseValue;
  const modifierSources: ModifierSource[] = [];

  const sets = relevant.filter(m => m.operation === 'SET');
  if (sets.length > 0) {
    result = sets[sets.length - 1].value;
  }

  const multiplies = relevant.filter(m => m.operation === 'MULTIPLY');
  for (const mod of multiplies) {
    result = Math.floor(result * mod.value);
  }

  const adds = relevant.filter(m => m.operation === 'ADD');
  for (const mod of adds) {
    result += mod.value;
  }

  for (const mod of relevant) {
    modifierSources.push({
      sourceName: mod.sourceName,
      operation: mod.operation,
      value: mod.value,
    });
  }

  return {
    base: baseValue,
    modified: result,
    hasModifier: result !== baseValue,
    modifierSources: result !== baseValue ? modifierSources : [],
  };
}

export function collectAllModifiers(sheet: CharacterSheetResponse): SourcedModifier[] {
  const modifiers: SourcedModifier[] = [];

  for (const entry of sheet.inventoryArmors ?? []) {
    if (entry.equipped && entry.armor?.features) {
      for (const feature of entry.armor.features) {
        if (feature.modifiers) {
          modifiers.push(...feature.modifiers.map(m => toSourced(m, entry.armor!.name)));
        }
      }
    }
  }

  for (const entry of sheet.inventoryWeapons ?? []) {
    if (entry.equipped && entry.weapon?.features) {
      for (const feature of entry.weapon.features) {
        if (feature.modifiers) {
          modifiers.push(...feature.modifiers.map(m => toSourced(m, entry.weapon!.name)));
        }
      }
    }
  }

  collectCardModifiers(sheet.subclassCards, modifiers);
  collectCardModifiers(sheet.ancestryCards, modifiers);
  collectCardModifiers(sheet.communityCards, modifiers);

  return modifiers;
}

/** Name of the Galapa ancestry feature that adds Proficiency to both damage thresholds. */
const SHELL_FEATURE_NAME = 'shell';
const DAMAGE_THRESHOLD_TARGETS = ['MAJOR_DAMAGE_THRESHOLD', 'SEVERE_DAMAGE_THRESHOLD'];

/**
 * The threshold bonus from an ancestry's Shell feature. A stored modifier holds a fixed value, so
 * it cannot express a bonus that grows with Proficiency. Matched by feature name so a mixed
 * ancestry that took Shell gets it too. Yields nothing if the stored data already carries a
 * threshold modifier on the feature, so the bonus is never counted twice.
 *
 * @param proficiency The character's Proficiency after modifiers.
 */
export function collectShellModifiers(
  ancestryCards: AncestryCardResponse[] | undefined,
  proficiency: number,
): SourcedModifier[] {
  for (const card of ancestryCards ?? []) {
    const shell = card.features?.find(feature => feature.name?.trim().toLowerCase() === SHELL_FEATURE_NAME);
    if (!shell) continue;
    if (shell.modifiers?.some(m => DAMAGE_THRESHOLD_TARGETS.includes(m.target))) return [];
    return DAMAGE_THRESHOLD_TARGETS.map(target => ({
      target,
      operation: 'ADD',
      value: proficiency,
      sourceName: card.name,
    }));
  }
  return [];
}

function collectCardModifiers(
  cards: { name: string; features?: FeatureResponse[] }[] | undefined,
  modifiers: SourcedModifier[],
): void {
  for (const card of cards ?? []) {
    for (const feature of card.features ?? []) {
      if (feature.modifiers) {
        modifiers.push(...feature.modifiers.map(m => toSourced(m, card.name)));
      }
    }
  }
}

function toSourced(mod: ModifierResponse, sourceName: string): SourcedModifier {
  return {
    target: mod.target,
    operation: mod.operation as SourcedModifier['operation'],
    value: mod.value,
    sourceName,
  };
}
