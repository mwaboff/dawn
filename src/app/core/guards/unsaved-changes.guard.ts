import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

import { SignOut } from '../services/sign-out.service';

/** A page that can ask before unsaved changes are lost. */
export interface HoldsChanges {
  canLeave(): boolean | Promise<boolean>;
}

/** While the user is signing out, `SignOut` asks instead, and no page is left before it is done. There is no page where the visitor is asked to sign in. */
export const unsavedChangesGuard: CanDeactivateFn<HoldsChanges | null> = page => {
  const signOut = inject(SignOut);
  return signOut.isUnderway() ? signOut.isSignedOut() : (page?.canLeave() ?? true);
};
