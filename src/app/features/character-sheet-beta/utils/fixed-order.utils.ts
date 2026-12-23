import { CharacterSheetView, DomainCardSummary } from '../../character-sheet/models/character-sheet-view.model';

/**
 * Puts domain cards and Experiences in an order that never changes, because the server sends them in
 * a different one each time: cards by level, then name, and Experiences as the character gained them.
 */
export function inFixedOrder(view: CharacterSheetView): CharacterSheetView {
  return {
    ...view,
    equippedDomainCards: [...view.equippedDomainCards].sort(byLevelAndName),
    vaultDomainCards: [...view.vaultDomainCards].sort(byLevelAndName),
    experiences: [...view.experiences].sort((a, b) => a.id - b.id),
  };
}

/** A restricted card doesn't say its level, so it goes last. */
function byLevelAndName(a: DomainCardSummary, b: DomainCardSummary): number {
  return (a.level ?? 99) - (b.level ?? 99) || a.name.localeCompare(b.name) || a.id - b.id;
}
