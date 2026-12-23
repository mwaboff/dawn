import { CanDeactivateFn } from '@angular/router';

/** A page that can ask before unsaved changes are lost. */
export interface HoldsChanges {
  canLeave(): boolean | Promise<boolean>;
}

export const unsavedChangesGuard: CanDeactivateFn<HoldsChanges> = page => page.canLeave();
