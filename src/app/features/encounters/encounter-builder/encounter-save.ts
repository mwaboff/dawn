import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { Observable, ReplaySubject, TimeoutError, catchError, finalize, map, of, switchMap, tap, timeout } from 'rxjs';

import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { EncounterService } from '../../../shared/services/encounter.service';
import { ANSWER_TIMEOUT_MS } from '../../../shared/utils/save-queue';
import { EncounterDraft } from './encounter-draft';
import { BUILDER_EXPAND } from './encounter-builder.mapper';
import { SentDraft } from './sent-draft';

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
const UNCONFIRMED = "Couldn't reach the server, so it isn't known whether the encounter was saved. It may be there already. Your changes are still here.";

const CHANGED_ELSEWHERE = 'A newer version was saved elsewhere. Load it and lose your changes here, or keep yours and replace it when you save.';
const DELETED = "This encounter was deleted elsewhere, so it can't be saved.";

/** Sends the builder's draft to the server, and says how that stands. */
export class EncounterSave {
  /** Null until a new encounter has been saved. */
  readonly encounterId = signal<number | null>(null);
  readonly saving = signal(false);

  /** What was on screen when a save last failed, so the next edit takes the message down. */
  private readonly failure = signal<{ text: string; message: string } | null>(null);
  private lastSave: Observable<EncounterResponse | null> = of(null);

  /**
   * Set when the encounter is not what this screen knows: the newer version, or null if it was deleted.
   * Nothing is sent while it is set.
   */
  readonly conflict = signal<{ newer: EncounterResponse | null } | null>(null);
  readonly conflictMessage = computed(() => this.conflict()?.newer ? CHANGED_ELSEWHERE : DELETED);
  /** The question to the server that is on its way. */
  private pendingCheck: Observable<EncounterResponse | null> | null = null;
  /** Saves that failed. They may have arrived all the same. */
  private failedSaves: SentDraft[] = [];
  private lastCheckFailed = false;

  readonly status = computed<SaveStatus>(() => {
    if (this.saving()) return 'saving';
    if (!this.draft.hasUnsavedChanges()) return this.encounterId() === null ? 'none' : 'saved';
    return this.failure()?.text === this.draft.text() ? 'failed' : 'unsaved';
  });
  readonly message = computed(() => this.conflict() ? '' : SAVE_MESSAGES[this.status()]);
  readonly failureMessage = computed(() => this.failure()?.message ?? FAILED);
  /** The last save got no answer, and may have made the encounter. */
  readonly isUnconfirmed = computed(() => this.failure()?.message === UNCONFIRMED);

  /** `afterLoad` runs when a version from the server has been put into the form. */
  constructor(
    private readonly draft: EncounterDraft,
    private readonly encounterService: EncounterService,
    private readonly afterLoad: () => void = () => undefined,
  ) {}

  /** Waits for the save and the question that are on their way, if any. */
  settled(): Observable<unknown> {
    return this.saveOnItsWay().pipe(switchMap(() => this.checkOnItsWay()));
  }

  private saveOnItsWay(): Observable<unknown> {
    return this.saving() ? this.lastSave : of(null);
  }

  private checkOnItsWay(): Observable<unknown> {
    return this.pendingCheck ?? of(null);
  }

  /**
   * Asks the server whether the encounter is still what this screen knows, after any save on its way.
   * Gives the newer version if it was loaded into the form. Without an answer, nothing changes.
   */
  check(): Observable<EncounterResponse | null> {
    const id = this.encounterId();
    if (id === null || this.pendingCheck) return of(null);

    const answer = new ReplaySubject<EncounterResponse | null>(1);
    const saved$ = this.saveOnItsWay();
    this.pendingCheck = answer;
    saved$.pipe(
      switchMap(() => this.encounterService.getEncounter(id, BUILDER_EXPAND).pipe(timeout(ANSWER_TIMEOUT_MS))),
      map(response => {
        this.lastCheckFailed = false;
        const found = this.draft.catchUp(response, this.failedSaves);
        this.conflict.set(found === 'changed' ? { newer: response } : null);
        // What was sent before has no say over a version that came after it.
        if (found === 'loaded' || found === 'recognised') this.failedSaves = [];
        if (found !== 'loaded') return null;
        this.afterLoad();
        return response;
      }),
      catchError((error: unknown) => {
        this.lastCheckFailed = true;
        if (error instanceof HttpErrorResponse && error.status === 404) this.conflict.set({ newer: null });
        return of(null);
      }),
      finalize(() => (this.pendingCheck = null)),
    ).subscribe(answer);
    return answer;
  }

  /** The GM's answer to a newer version: show that one, or keep this one and replace it with the next save. */
  choose(version: 'newer' | 'this'): void {
    const newer = this.conflict()?.newer;
    if (!newer) return;
    if (version === 'newer') this.draft.load(newer);
    else this.draft.saveOver(newer);
    this.failedSaves = [];
    this.failure.set(null);
    this.conflict.set(null);
    if (version === 'newer') this.afterLoad();
  }

  /**
   * Asks the server first, as this page may have stayed in front while the encounter was saved elsewhere,
   * and then sends the form as it was at the call. Gives null when it failed or was held back, and the newer
   * version when that was loaded instead. The answer to a save is not copied back into the form: the GM may
   * have typed more meanwhile.
   */
  send(): Observable<EncounterResponse | null> {
    // Before `saving` and `lastSave` are set: the check waits for them.
    const check$ = this.pendingCheck ?? this.check();
    this.saving.set(true);
    this.failure.set(null);

    const sent = this.draft.toSend();
    const done = new ReplaySubject<EncounterResponse | null>(1);
    this.lastSave = done;
    check$.pipe(
      switchMap(newer => {
        if (newer) return of(newer);
        return this.conflict() ? of(null) : this.post(sent);
      }),
      tap(() => this.saving.set(false)),
    ).subscribe(done);
    return done;
  }

  private post(sent: SentDraft): Observable<EncounterResponse | null> {
    // With no answer now or to an earlier save, the server may hold either campaign.
    const { payload, clearsCampaign } = this.draft.toRequest(sent, this.lastCheckFailed && this.failedSaves.length > 0);
    const id = this.encounterId();
    const request$ = id === null
      ? this.encounterService.createEncounter(payload)
      // The server reads a missing value as "leave it alone", so removing one is said outright.
      : this.encounterService.updateEncounter(id, {
        ...payload, clearEnvironment: payload.environmentId === undefined, clearCampaign: clearsCampaign || undefined,
      });

    return request$.pipe(
      // Without a limit, a lost answer would leave Save and the fight button waiting for good.
      timeout(ANSWER_TIMEOUT_MS),
      catchError((error: unknown) => {
        const refused = error instanceof HttpErrorResponse && error.status === 403 && payload.campaignId !== undefined;
        // Too late, or the connection broke.
        const unanswered = error instanceof TimeoutError || (error instanceof HttpErrorResponse && error.status === 0);
        const unconfirmed = id === null && unanswered;
        this.failedSaves.push(sent);
        this.failure.set({ text: this.draft.text(), message: refused ? FAILED_CAMPAIGN : unconfirmed ? UNCONFIRMED : FAILED });
        return of(null);
      }),
      tap(response => {
        if (!response) return;
        this.failedSaves = [];
        this.encounterId.set(response.id);
        this.draft.markSaved(sent, response);
      }),
    );
  }
}
