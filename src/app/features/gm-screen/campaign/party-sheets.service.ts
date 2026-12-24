import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, catchError, defer, filter, from, mergeMap, tap, timeout } from 'rxjs';

import { CharacterSheetService } from '../../../core/services/character-sheet.service';
import { CampaignCharacterSheet } from '../../../shared/models/campaign-api.model';
import { ANSWER_TIMEOUT_MS } from '../../../shared/utils/save-queue';
import { cardBonuses, experienceStats } from '../../character-sheet-beta/utils/actions/card-bonuses.utils';
import { inFixedOrder } from '../../character-sheet-beta/utils/fixed-order.utils';
import { CharacterSheetView } from '../../character-sheet/models/character-sheet-view.model';
import { mapToCharacterSheetView } from '../../character-sheet/utils/character-sheet-view.mapper';
import { CharacterSheetResponse } from '../../create-character/models/character-sheet-api.model';
import { GmScreenContext } from './gm-screen-context.service';

/** Everything `PartyMemberDetail` shows. Keep the two in step. */
const EXPAND_FIELDS = [
  'experiences',
  'communityCards',
  'ancestryCards',
  'class',
  'subclassCards',
  'domainCards',
  'inventoryWeapons',
  'inventoryArmors',
  'inventoryItems',
  'features',
  'actions',
  'associatedDomain',
  'costTags',
  'modifiers',
];

/** A sheet as this page shows it, with the Hope slots that companions add to the sheet's own maximum. */
export type PartySheet = CharacterSheetView & { readonly companionHopeSlots: number };

/** Four at a time: enough to fill a typical party in one round trip without flooding the API. */
const FETCH_CONCURRENCY = 4;

/**
 * The character sheets of everyone in the campaign. Provided by the campaign page, like
 * {@link GmScreenContext}, whose campaign says who that is.
 *
 * The last sheet that loaded stays until a newer one arrives, also when loading fails.
 */
@Injectable()
export class PartySheets {
  private readonly context = inject(GmScreenContext);
  private readonly characterSheetService = inject(CharacterSheetService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly loadedSheets = signal<ReadonlyMap<number, PartySheet>>(new Map());
  private readonly failed = signal<ReadonlyMap<number, number | null>>(new Map());

  readonly sheets = this.loadedSheets.asReadonly();
  /**
   * Whose last load failed, and when the sheet on screen was last known to be current. Null if none
   * has loaded.
   */
  readonly failedSince = this.failed.asReadonly();

  /** The `lastModifiedAt` of each loaded sheet. */
  private readonly dates = new Map<number, string>();
  /** When each sheet was last known to be current: it was loaded, or the campaign had its date. */
  private readonly currentAt = new Map<number, number>();
  /** The load that each sheet is waiting for. Answers to older ones are ignored. */
  private readonly currentLoads = new Map<number, object>();

  /**
   * Loads the sheets that are missing, failed, or older than the campaign says. Call it with each new
   * answer about the campaign, which is also what shows that the other sheets are still current.
   */
  loadChanged(): void {
    const changed: CampaignCharacterSheet[] = [];
    for (const member of this.members()) {
      if (this.currentLoads.has(member.id)) continue;
      if (this.failed().has(member.id) || this.dates.get(member.id) !== member.lastModifiedAt) changed.push(member);
      else this.currentAt.set(member.id, Date.now());
    }
    this.load(changed).subscribe();
  }

  /**
   * Loads every sheet. Edits to custom items and cards change what a sheet shows, but not its date.
   *
   * @returns completes once every sheet has loaded or failed. Nothing is sent before it is subscribed to.
   */
  loadAll(): Observable<unknown> {
    return defer(() => this.load(this.members()));
  }

  private members(): CampaignCharacterSheet[] {
    const campaign = this.context.campaign();
    return [...(campaign?.playerCharacters ?? []), ...(campaign?.nonPlayerCharacters ?? [])];
  }

  private load(members: readonly CampaignCharacterSheet[]): Observable<unknown> {
    const load = {};
    members.forEach(({ id }) => this.currentLoads.set(id, load));
    return from(members).pipe(
      mergeMap(({ id }) => this.fetch(id, load), FETCH_CONCURRENCY),
      takeUntilDestroyed(this.destroyRef),
    );
  }

  private fetch(id: number, load: object): Observable<unknown> {
    const isCurrent = () => this.currentLoads.get(id) === load;
    return defer(() => (isCurrent() ? this.characterSheetService.getCharacterSheet(id, EXPAND_FIELDS) : EMPTY)).pipe(
      // A sheet that never answers would otherwise not be loaded again.
      timeout({ first: ANSWER_TIMEOUT_MS }),
      filter(isCurrent),
      tap(response => {
        this.currentLoads.delete(id);
        this.dates.set(id, response.lastModifiedAt);
        this.currentAt.set(id, Date.now());
        this.loadedSheets.update(current => new Map(current).set(id, toPartySheet(response)));
        this.setFailed(id, false);
      }),
      catchError(() => {
        if (isCurrent()) {
          this.currentLoads.delete(id);
          this.setFailed(id, true);
        }
        return EMPTY;
      }),
    );
  }

  private setFailed(id: number, hasFailed: boolean): void {
    if (this.failed().has(id) === hasFailed) return;
    this.failed.update(current => {
      const next = new Map(current);
      if (hasFailed) next.set(id, this.currentAt.get(id) ?? null);
      else next.delete(id);
      return next;
    });
  }
}

/**
 * Counts what the player's cards give at the moment, as the beta sheet does while its card buttons
 * are shown.
 */
function toPartySheet(response: CharacterSheetResponse): PartySheet {
  const bonuses = cardBonuses(response);
  const view = inFixedOrder(mapToCharacterSheetView(response, bonuses));
  const experiences = experienceStats(view.experiences, bonuses)
    .map(({ modifier, ...experience }) => ({ ...experience, modifier: modifier.modified }));
  return { ...view, experiences, companionHopeSlots: response.companionGrantedHopeSlots ?? 0 };
}
