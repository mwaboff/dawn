/** The Review button. Once the character exists, only its remaining details are left to save. */
export function submitLabel(submitting: boolean, createdSheetId: number | null): string {
  if (submitting) return createdSheetId === null ? 'Creating Character...' : 'Saving...';
  return createdSheetId === null ? 'Create Character' : 'Finish saving';
}
