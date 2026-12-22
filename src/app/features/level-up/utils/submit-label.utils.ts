/** The Review button. Once the level-up itself is saved, only the new stances are left. */
export function submitLabel(submitting: boolean, levelUpSaved = false): string {
  if (levelUpSaved) return submitting ? 'Saving...' : 'Finish saving';
  return submitting ? 'Leveling Up...' : 'Level Up!';
}
