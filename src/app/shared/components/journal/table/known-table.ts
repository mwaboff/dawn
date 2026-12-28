import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, Signal, computed, inject } from '@angular/core';

import { AuthService } from '../../../../core/services/auth.service';
import { createStoredIds } from '../../../utils/stored-ids';

/**
 * What this user has seen on the table with this device, or has put away, so that it doesn't ask for attention
 * again: the last page, by its `since`, as the same one shown another time is something new, or the last live line,
 * by its ID. Make it in a field of the component.
 */
export class KnownTable {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly authService = inject(AuthService);
  private readonly stored = computed(() => createStoredIds({
    storageKey: `journal-${this.kind}:${this.authService.user()?.id}:${this.campaignId()}`, isBrowser: this.isBrowser,
  }));

  constructor(private readonly campaignId: Signal<number>, private readonly kind: 'table' | 'line' = 'table') {}

  has(id: string): boolean {
    return this.stored().ids()?.includes(id) === true;
  }

  add(id: string): void {
    this.stored().update(() => [id]);
  }
}
