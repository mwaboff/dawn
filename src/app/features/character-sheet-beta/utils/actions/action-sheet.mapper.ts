import { WeaponTrait } from '../../../../shared/models/weapon-api.model';
import { CharacterSheetResponse } from '../../../create-character/models/character-sheet-api.model';
import { CharacterSheetView, DomainCardSummary, WeaponDisplay } from '../../../character-sheet/models/character-sheet-view.model';
import { weaponAttackBonuses } from '../../../character-sheet/utils/roll-request.utils';
import { highestSpellcastTrait } from '../../../character-sheet/utils/spellcast-trait.utils';
import { ActionSheet, ActionSource, AttackTrait, CardBonus } from '../../models/card-action.model';
import { rollBonuses } from './standing-bonuses.utils';

/** An attack without a weapon uses Strength or Finesse. */
const UNARMED: readonly AttackTrait[] = [
  { label: 'Strength', trait: 'STRENGTH', bonuses: [] },
  { label: 'Finesse', trait: 'FINESSE', bonuses: [] },
];

/** @param bonuses the ones `view` was made with, for the rolls */
export function toActionSheet(
  raw: CharacterSheetResponse,
  view: CharacterSheetView,
  bonuses: readonly CardBonus[],
): ActionSheet {
  const hopeMax = view.hopeMax.modified + (raw.companionGrantedHopeSlots ?? 0);
  return {
    // Losing a companion can leave more Hope saved than fits.
    hopeMarked: Math.min(view.hopeMarked, hopeMax),
    hopeMax,
    stressMarked: view.stressMarked,
    stressMax: view.stressMax.modified,
    hitPointMarked: view.hitPointMarked,
    hitPointMax: view.hitPointMax.modified,
    armorMarked: view.armorMarked,
    armorMax: view.armorScore.modified,
    armorEquipped: view.activeArmor !== null,
    proficiency: view.proficiency.modified,
    traits: traitValues(view),
    spellcastTrait: highestSpellcastTrait(raw, view),
    attackTraits: attackTraits([view.activePrimaryWeapon, view.activeSecondaryWeapon]),
    primaryAttackTraits: attackTraits([view.activePrimaryWeapon]),
    ...rollBonuses(bonuses),
    loadoutDomains: domainsOf(view.equippedDomainCards),
    vaultDomains: domainsOf(view.vaultDomainCards),
    experiences: view.experiences,
  };
}

function traitValues(view: CharacterSheetView): Record<WeaponTrait, number> {
  const entries = view.traits.map(trait => [trait.name.toUpperCase(), trait.modifier.modified]);
  return Object.fromEntries(entries) as Record<WeaponTrait, number>;
}

function attackTraits(weapons: readonly (WeaponDisplay | null)[]): readonly AttackTrait[] {
  const armed = weapons
    .filter(weapon => weapon !== null)
    .filter(({ trait }) => trait !== '')
    .map(weapon => ({
      label: `${weapon.name} (${weapon.trait})`,
      trait: weapon.trait.toUpperCase() as WeaponTrait,
      bonuses: weaponAttackBonuses(weapon),
    }));
  return armed.length > 0 ? armed : UNARMED;
}

function domainsOf(cards: readonly DomainCardSummary[]): string[] {
  return cards.flatMap(card => card.domainName ?? []);
}

/** The numbers the player last entered, by {@link sourceKey}. */
export type LastAmounts = Readonly<Record<number, number>>;

/** Tells the features on a sheet apart. Action IDs are unique, so the first one will do. */
export function sourceKey({ actions }: Pick<ActionSource, 'actions'>): number {
  return actions[0].id;
}

/** One source per feature that has actions, because each has its own name and text. */
export function toActionSources(card: DomainCardSummary, lastAmounts: LastAmounts = {}): ActionSource[] {
  return card.features.flatMap(({ name, description, actions = [] }) => actions.length === 0 ? [] : [{
    cardId: card.id,
    name: name || card.name,
    description,
    actions,
    states: card.actionStates ?? [],
    tokens: card.tokens ?? 0,
    lastAmount: lastAmounts[sourceKey({ actions })],
  }]);
}
