import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { Observable, ReplaySubject, TimeoutError, catchError, of, tap, timeout } from 'rxjs';

import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { EncounterService } from '../../../shared/services/encounter.service';
import { ANSWER_TIMEOUT_MS } from '../../../shared/utils/save-queue';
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

const FAILED = "Couldn't save. Your changes are still here.";
/** The server refuses a campaign the user does not run. */
const FAILED_CAMPAIGN = "Couldn't save: you don't run that campaign any more. Choose another, or none.";

/** A new encounter may be there all the same, and saving once more would make a second one. */
const UNCONFIRMED = "Couldn't reach the server, so it isn't known whether the encounter was saved. It may be there already.";

/** Sends the builder's draft to the server, and says how that stands. */
export class EncounterSave {
  /** Null until a new encounter has been saved. */
  readonly encounterId = signal<number | null>(null);
  readonly saving = signal(false);

  /** What was on screen when a save last failed, so the next edit takes the message down. */
  private readonly failure = signal<{ text: string; message: string } | null>(null);
  private last: Observable<EncounterResponse | null> = of(null);

  readonly status = computed<SaveStatus>(() => {
    if (this.saving()) return 'saving';
    if (!this.draft.hasUnsavedChanges()) return this.encounterId() === null ? 'none' : 'saved';
    return this.failure()?.text === this.draft.text() ? 'failed' : 'unsaved';
  });
  readonly message = computed(() => SAVE_MESSAGES[this.status()]);
  readonly failureMessage = computed(() => this.failure()?.message ?? FAILED);
  /** The last save got no answer, and may have made the encounter. */
  readonly isUnconfirmed = computed(() => this.failure()?.message === UNCONFIRMED);

  constructor(private readonly draft: EncounterDraft, private readonly encounterService: EncounterService) {}

  /** The save that is on its way, or the last one. */
  pending(): Observable<EncounterResponse | null> {
    return this.last;
  }

  /**
   * Sends at once, and gives null when it failed. The response is not copied back into the form: the GM may
   * have typed more since sending.
   */
  send(): Observable<EncounterResponse | null> {
    this.saving.set(true);
    this.failure.set(null);

    const sent = this.draft.toSend();
    const { payload, clearsCampaign } = sent;
    const id = this.encounterId();
    const request$ = id === null
      ? this.encounterService.createEncounter(payload)
      // The server reads a missing value as "leave it alone", so removing one is said outright.
      : this.encounterService.updateEncounter(id, {
        ...payload, clearEnvironment: payload.environmentId === undefined, clearCampaign: clearsCampaign || undefined,
      });

    const done = new ReplaySubject<EncounterResponse | null>(1);
    this.last = done;
    request$.pipe(
      // Without a limit, a lost answer would leave Save and the fight button waiting for good.
      timeout(ANSWER_TIMEOUT_MS),
      catchError((error: unknown) => {
        const refused = error instanceof HttpErrorResponse && error.status === 403 && payload.campaignId !== undefined;
        const unconfirmed = id === null && error instanceof TimeoutError;
        this.failure.set({ text: this.draft.text(), message: refused ? FAILED_CAMPAIGN : unconfirmed ? UNCONFIRMED : FAILED });
        return of(null);
      }),
      tap(response => {
        this.saving.set(false);
        if (!response) return;
        this.encounterId.set(response.id);
        this.draft.markSaved(sent, response);
      }),
    ).subscribe(done);
    return done;
  }
}
