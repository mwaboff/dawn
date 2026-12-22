/** How a batch of new cards fits in the loadout, given that one card can be unequipped for it. */
export type LoadoutFit = 'fits' | 'needs-unequip' | 'too-many';

export function loadoutFit(newCardCount: number, equippedCount: number, maxEquipped: number): LoadoutFit {
  const overflow = equippedCount + newCardCount - maxEquipped;
  if (overflow <= 0) return 'fits';
  return overflow === 1 ? 'needs-unequip' : 'too-many';
}

/** Whether a traded-in card can be equipped, once the card given up has left the loadout. */
export function canEquipTradeIn(
  loadoutCardIds: readonly number[],
  tradedOutCardId: number | undefined,
  maxEquipped: number,
): boolean {
  return loadoutCardIds.filter(id => id !== tradedOutCardId).length < maxEquipped;
}
