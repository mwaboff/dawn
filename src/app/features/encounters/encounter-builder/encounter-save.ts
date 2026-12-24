import { computed, signal } from '@angular/core';
import { Observable, catchError, of, tap } from 'rxjs';

import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { EncounterService } from '../../../shared/services/encounter.service';
import { EncounterDraft } from './encounter-draft';

/** 'none' is a new encounter nobody has touched: there is nothing saved and nothing to lose. */
export type SaveStatus = 'none' | 'saving' | 'saved' | 'unsaved' | 'failed';

/** A failed save has a line of its own, with a button. */
const SAVE_MESSAGES: Record<SaveStatus, string> = {
  none: '',
  saving: '',
  saved: 'Saved',
  unsaved: 'Unsaved changes',
  failed: '',
};

/** Sends the builder's draft to the server, and says how that stands. */
export class EncounterSave {
  /** Null until a new encounter has been saved. */
  readonly encounterId = signal<number | null>(null);
  readonly saving = signal(false);

  /** What was on screen when a save last failed, so the next edit takes the message down. */
  private readonly onScreenAtFailure = signal<string | null>(null);

  readonly status = computed<SaveStatus>(() => {
    if (this.saving()) return 'saving';
    if (!this.draft.hasUnsavedChanges()) return this.encounterId() === null ? 'none' : 'saved';
    return this.onScreenAtFailure() === this.draft.text() ? 'failed' : 'unsaved';
  });
  readonly message = computed(() => SAVE_MESSAGES[this.status()]);

  constructor(private readonly draft: EncounterDraft, private readonly encounterService: EncounterService) {}

  /**
   * Gives null when it failed. The response is not copied back into the form: the GM may have typed more
   * since sending.
   */
  send(): Observable<EncounterResponse | null> {
    this.saving.set(true);
    this.onScreenAtFailure.set(null);

    const sent = this.draft.toSend();
    const { payload } = sent;
    const id = this.encounterId();
    const request$ = id === null
      ? this.encounterService.createEncounter(payload)
      // The server reads a missing environment as "leave it alone", so removing one is said outright.
      : this.encounterService.updateEncounter(id, { ...payload, clearEnvironment: payload.environmentId === undefined });

    return request$.pipe(
      catchError(() => of(null)),
      tap(response => {
        this.saving.set(false);
        if (!response) {
          this.onScreenAtFailure.set(this.draft.text());
          return;
        }
        this.encounterId.set(response.id);
        this.draft.markSaved(sent, response);
      }),
    );
  }
}
