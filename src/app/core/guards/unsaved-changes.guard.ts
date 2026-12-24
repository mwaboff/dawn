import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

import { SignOut } from '../services/sign-out.service';

/** A page that can ask before unsaved changes are lost. */
export interface HoldsChanges {
  canLeave(): boolean | Promise<boolean>;
}

/** While the user is signing out, `SignOut` asks instead, and no page is left before it is done. */
export const unsavedChangesGuard: CanDeactivateFn<HoldsChanges> = page => {
  const signOut = inject(SignOut);
  return signOut.isUnderway() ? signOut.isSignedOut() : page.canLeave();
};
