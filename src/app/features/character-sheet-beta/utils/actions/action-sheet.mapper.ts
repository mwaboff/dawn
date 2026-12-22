import { WeaponTrait } from '../../../../shared/models/weapon-api.model';
import { CharacterSheetView, DomainCardSummary } from '../../../character-sheet/models/character-sheet-view.model';
import { highestSpellcastTrait } from '../../../character-sheet/utils/spellcast-trait.utils';
import { RestStateSources } from '../../components/rest/utils/rest-state.mapper';
import { ActionSheet, ActionSource, AttackTrait } from '../../models/card-action.model';
import { rollBonuses } from './standing-bonuses.utils';

/** The live values, so a pip toggled a moment ago counts. */
export type ActionSheetSources = Pick<
  RestStateSources,
  'view' | 'raw' | 'hitPointMarked' | 'stressMarked' | 'armorMarked' | 'hopeHeld' | 'hopeCap'
>;

/** An attack without a weapon uses Strength or Finesse. */
const UNARMED: readonly AttackTrait[] = [
  { label: 'Strength', trait: 'STRENGTH' },
  { label: 'Finesse', trait: 'FINESSE' },
];

/** Null until the sheet has loaded. */
export function toActionSheet(sources: ActionSheetSources): ActionSheet | null {
  const { view, raw } = sources;
  if (!view || !raw) return null;
  const sheet: ActionSheet = {
    hopeMarked: sources.hopeHeld,
    hopeMax: sources.hopeCap,
    stressMarked: sources.stressMarked,
    stressMax: view.stressMax.modified,
    hitPointMarked: sources.hitPointMarked,
    hitPointMax: view.hitPointMax.modified,
    armorMarked: sources.armorMarked,
    armorMax: view.armorScore.modified,
    armorEquipped: view.activeArmor !== null,
    proficiency: view.proficiency.modified,
    traits: traitValues(view),
    spellcastTrait: highestSpellcastTrait(raw, view),
    attackTraits: attackTraits(view),
    attackBonuses: [],
    damageBonuses: [],
    loadoutDomains: domainsOf(view.equippedDomainCards),
    vaultDomains: domainsOf(view.vaultDomainCards),
  };
  return { ...sheet, ...rollBonuses(view.equippedDomainCards.flatMap(card => toActionSources(card)), sheet) };
}

function traitValues(view: CharacterSheetView): Record<WeaponTrait, number> {
  const entries = view.traits.map(trait => [trait.name.toUpperCase(), trait.modifier.modified]);
  return Object.fromEntries(entries) as Record<WeaponTrait, number>;
}

function attackTraits(view: CharacterSheetView): readonly AttackTrait[] {
  const armed = [view.activePrimaryWeapon, view.activeSecondaryWeapon]
    .filter(weapon => !!weapon?.trait)
    .map(weapon => ({
      label: `${weapon!.name} (${weapon!.trait})`,
      trait: weapon!.trait.toUpperCase() as WeaponTrait,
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
  return card.features.flatMap(({ name, actions = [] }) => actions.length === 0 ? [] : [{
    cardId: card.id,
    name: name || card.name,
    actions,
    states: card.actionStates ?? [],
    tokens: card.tokens ?? 0,
    lastAmount: lastAmounts[sourceKey({ actions })],
  }]);
}
