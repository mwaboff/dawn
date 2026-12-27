import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, Signal, computed, inject } from '@angular/core';

import { AuthService } from '../../../../core/services/auth.service';
import { JournalTableNote } from '../../../models/journal-api.model';
import { createStoredIds } from '../../../utils/stored-ids';

/**
 * What this user has seen on the table with this device, or has put away, so that it doesn't ask for attention
 * again. The same page shown another time is something new. Make it in a field of the component.
 */
export class KnownTable {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly authService = inject(AuthService);
  private readonly stored = computed(() => createStoredIds({
    storageKey: `journal-table:${this.authService.user()?.id}:${this.campaignId()}`, isBrowser: this.isBrowser,
  }));

  constructor(private readonly campaignId: Signal<number>) {}

  has({ since }: JournalTableNote): boolean {
    return this.stored().ids()?.includes(since) === true;
  }

  add({ since }: JournalTableNote): void {
    this.stored().update(() => [since]);
  }
}
