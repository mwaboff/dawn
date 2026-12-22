import { Injectable, inject } from '@angular/core';
import { Observable, map, of, switchMap } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { LootApiResponse, LootFilters } from '../../../shared/models/loot-api.model';
import { LootService } from '../../../shared/services/loot.service';
import { StartingItem } from '../utils/starting-items.utils';

const MAX_LOOT_NAME_LENGTH = 200;
const STARTING_ITEM_TIER = 1;

/**
 * A sheet's inventory holds catalogue records, not free text, and most starting items are too
 * ordinary to be in the catalogue. Finds the official record for one, then one the player made for
 * an earlier character, and otherwise creates a private one.
 */
@Injectable({ providedIn: 'root' })
export class StartingItemLootService {
  private readonly lootService = inject(LootService);
  private readonly authService = inject(AuthService);

  resolveLootId(item: StartingItem): Observable<number> {
    const name = item.name.slice(0, MAX_LOOT_NAME_LENGTH);

    return this.findOfficial(name).pipe(
      switchMap(official => (official ? of(official) : this.findOwn(name))),
      switchMap(existing => (existing ? of(existing) : this.createPrivateLoot(name, item))),
      map(loot => loot.id),
    );
  }

  private findOfficial(name: string): Observable<LootApiResponse | undefined> {
    return this.findByExactName(name, { isOfficial: true }, loot => loot.createdByUserId == null);
  }

  private findOwn(name: string): Observable<LootApiResponse | undefined> {
    const userId = this.authService.user()?.id;
    if (userId === undefined) return of(undefined);
    return this.findByExactName(name, { createdByUserId: userId }, loot => loot.createdByUserId === userId);
  }

  /**
   * The API's name filter is a substring match, so the exact match is made here. `isAllowed`
   * re-checks authorship on the result, so an item another player shared is never picked.
   */
  private findByExactName(
    name: string,
    filters: LootFilters,
    isAllowed: (loot: LootApiResponse) => boolean,
  ): Observable<LootApiResponse | undefined> {
    const wanted = name.trim().toLowerCase();
    return this.lootService
      .getLootRaw({ ...filters, name, size: 100 })
      .pipe(map(({ items }) => items.find(loot => loot.name?.trim().toLowerCase() === wanted && isAllowed(loot))));
  }

  private createPrivateLoot(name: string, item: StartingItem): Observable<LootApiResponse> {
    return this.lootService.createCustomLoot({
      name,
      description: name === item.name ? item.description : item.name,
      tier: STARTING_ITEM_TIER,
      isConsumable: item.isConsumable,
    });
  }
}
