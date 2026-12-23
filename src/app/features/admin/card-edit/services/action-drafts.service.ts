import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { FeatureEditService } from '../../../../shared/services/feature-edit.service';
import { FeatureDraft } from '../components/action-editor/utils/feature-draft';
import { AdminLookupService } from './admin-lookup.service';

/**
 * The actions being edited on one card, by feature. They live here rather than in the editor so
 * that closing a feature, or reloading the card after a save, keeps unsaved work.
 */
@Injectable()
export class ActionDrafts {
  private readonly featureEditService = inject(FeatureEditService);
  private readonly lookup = inject(AdminLookupService);

  private readonly drafts = signal<ReadonlyMap<number, FeatureDraft>>(new Map());
  private readonly dirtyDrafts = computed(() => [...this.drafts()].filter(([, draft]) => draft.dirty()));

  readonly dirty = computed(() => this.dirtyDrafts().length > 0);
  /** How many actions the next save deletes, with what players have saved for them. */
  readonly deletions = computed(() => this.dirtyDrafts().reduce((sum, [, draft]) => sum + draft.deletions(), 0));

  /** The draft of a feature, loaded the first time it is asked for. */
  open(featureId: number): FeatureDraft {
    const existing = this.drafts().get(featureId);
    if (existing) return existing;
    const draft = new FeatureDraft();
    this.drafts.update(drafts => new Map(drafts).set(featureId, draft));
    this.load(featureId);
    return draft;
  }

  load(featureId: number): void {
    const draft = this.open(featureId);
    draft.status.set('loading');
    const domains = this.lookup.list('domains').pipe(
      map(found => found.map(({ label }) => label)),
      // Without the names, only the card count of another domain can't be chosen.
      catchError(() => of([])),
    );
    forkJoin([this.featureEditService.getActions(featureId), domains]).subscribe({
      next: ([actions, names]) => draft.load(actions, names),
      error: () => draft.status.set('failed'),
    });
  }

  /** Forgets a deleted feature. */
  discard(featureId: number): void {
    this.drafts.update(drafts => new Map([...drafts].filter(([id]) => id !== featureId)));
  }

  /**
   * Saves every changed feature. What fails keeps its changes and says why beside them.
   *
   * @returns the features that weren't saved
   */
  save(): Observable<number[]> {
    const dirty = this.dirtyDrafts();
    const invalid = dirty.filter(([, draft]) => !draft.validate()).map(([id]) => id);
    if (dirty.length === 0 || invalid.length > 0) return of(this.pointOut(invalid));

    return forkJoin(dirty.map(([id, draft]) =>
      this.saveOne(id, draft).pipe(map(saved => (saved ? [] : [id]))),
    )).pipe(map(failed => this.pointOut(failed.flat())));
  }

  /** The API has no version to check against, so another admin's change is looked for just before saving. */
  private saveOne(featureId: number, draft: FeatureDraft): Observable<boolean> {
    return this.featureEditService.getActions(featureId).pipe(
      switchMap(current => {
        if (draft.changedElsewhere(current)) {
          draft.theirs.set(current);
          return of(false);
        }
        return this.featureEditService.replaceActions(featureId, draft.request()).pipe(
          map(saved => {
            draft.markSaved(saved);
            return true;
          }),
        );
      }),
      catchError((error: unknown) => {
        draft.showError(error);
        return of(false);
      }),
    );
  }

  private pointOut(failed: number[]): number[] {
    if (failed.length > 0) this.open(failed[0]).needsAttention.set(true);
    return failed;
  }
}
