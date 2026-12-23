import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { TimeoutError } from 'rxjs';

import { EncounterRunService } from '../../services/encounter-run.service';
import {
  EncounterRunAdversaryResponse,
  EncounterRunResponse,
  UpdateEncounterRunAdversaryRequest,
} from '../../models/encounter-run-api.model';
import { onPageReturn } from '../../utils/page-return.utils';
import { FightSaves } from './fight-saves';

/** What one save covers. A newer change to the same part replaces a save that is still waiting. */
export type FightPart = 'hp' | 'stress' | 'tokens' | 'note';

/** Something the GM has to know about the fight as a whole. */
export interface FightNotice {
  readonly text: string;
  /** Adversaries that are gone, with a note the GM typed and that was never saved. */
  readonly unsavedNotes: readonly EncounterRunAdversaryResponse[];
}

/** HP always goes with Defeated: the last circle changes both, and a replaced save is dropped whole. */
const VALUES_OF: Record<FightPart, (row: EncounterRunAdversaryResponse) => UpdateEncounterRunAdversaryRequest> = {
  hp: row => ({ hitPointsMarked: row.hitPointsMarked, isDefeated: row.isDefeated }),
  stress: row => ({ stressMarked: row.stressMarked }),
  tokens: row => ({ tokens: row.tokens }),
  note: row => ({ note: row.note ?? '' }),
};

const LABELS: Record<FightPart, string> = { hp: 'HP and Defeated', stress: 'Stress', tokens: 'Tokens', note: 'Note' };

const MARKS: readonly FightPart[] = ['hp', 'stress', 'tokens'];
const ALL_PARTS: readonly FightPart[] = [...MARKS, 'note'];

const keyOf = (rowId: number, part: FightPart) => `${rowId}-${part}`;

/**
 * Loads one fight and saves what the GM changes in it. A change is on screen at once and stays there
 * until it is saved, also when saving fails. Everything else on screen comes from the latest answer,
 * which always carries the whole fight.
 *
 * Saves go on after the view has closed, because what the GM changed last still has to reach the server.
 */
@Injectable()
export class FightState {
  private readonly runService = inject(EncounterRunService);
  private readonly saves = inject(FightSaves);

  private readonly shownRun = signal<EncounterRunResponse | null>(null);
  readonly run = this.shownRun.asReadonly();
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  /** The fight is on screen, but the last attempt to load it again failed. */
  readonly outOfDate = signal(false);
  readonly notice = signal<FightNotice | null>(null);

  private readonly failedKeys = signal<ReadonlySet<string>>(new Set());
  /** The fight whose answers may change the screen. None once the view has closed. */
  private runId: number | null = null;

  constructor() {
    onPageReturn(() => {
      if (this.shownRun()) this.load();
    });
    // Or a save refused later would load this fight again, in place of the one opened next.
    inject(DestroyRef).onDestroy(() => (this.runId = null));
  }

  open(runId: number): void {
    this.reset(runId, null);
    this.load();
  }

  /** Shows a fight that was just started, without loading it again. */
  replace(run: EncounterRunResponse): void {
    this.reset(run.id, run);
  }

  /** Loads through the queue: an answer from beside it could bring values from before the last save. */
  load(): void {
    const runId = this.runId;
    if (runId === null) return;

    this.saves.addLatest('load', this.runService.getRun(runId)).subscribe({
      next: run => this.fill(run),
      error: (error: unknown) => {
        if (runId === this.runId) this.onLoadFailed(error);
      },
    });
  }

  /**
   * Shows a change and saves it.
   *
   * @param values gets the adversary as it is now, which fast clicks may have changed since it was drawn.
   * @returns the adversary after the change
   */
  change(
    rowId: number,
    part: FightPart,
    values: (row: EncounterRunAdversaryResponse) => UpdateEncounterRunAdversaryRequest,
  ): EncounterRunAdversaryResponse | undefined {
    const row = this.findRow(rowId);
    if (!row) return undefined;

    const changed = { ...row, ...values(row) };
    this.shownRun.update(run =>
      run && { ...run, adversaries: run.adversaries.map(other => (other.id === rowId ? changed : other)) },
    );
    this.save(changed, part);
    return changed;
  }

  /** Sends an adversary's failed changes again. */
  retry(rowId: number): void {
    const row = this.findRow(rowId);
    if (row) this.failedParts(rowId).forEach(part => this.save(row, part));
  }

  /** What could not be saved for an adversary, such as "Stress, Note", or null. */
  failedLabel(rowId: number): string | null {
    return this.failedParts(rowId).map(part => LABELS[part]).join(', ') || null;
  }

  hasUnsavedChanges(): boolean {
    return !!this.shownRun()?.adversaries.some(row => this.unsavedParts(row.id).length > 0);
  }

  private save(row: EncounterRunAdversaryResponse, part: FightPart): void {
    // Not `runId`: a note typed last arrives while the view is closing.
    const runId = this.shownRun()?.id;
    if (runId === undefined) return;

    const key = keyOf(row.id, part);
    this.setFailed(key, false);

    this.saves.addLatest(key, this.runService.updateAdversary(runId, row.id, VALUES_OF[part](row))).subscribe({
      next: run => {
        this.setFailed(key, false);
        this.fill(run);
      },
      error: (error: unknown) => {
        if (runId !== this.runId) return;
        this.setFailed(key, true);
        if (mayHaveChangedElsewhere(error)) this.load();
      },
    });
  }

  private fill(answer: EncounterRunResponse): void {
    if (answer.id !== this.runId) return;

    const shown = this.shownRun();
    if (shown) {
      this.dropChangesThatCannotBeSaved(shown, answer);
    } else {
      // The load waited for every save before it, so what is still unsaved failed on an earlier visit.
      this.giveUp(answer.adversaries, ALL_PARTS);
    }

    this.shownRun.set({
      ...answer,
      adversaries: answer.adversaries.map(row => ({ ...row, ...this.unsavedValues(row.id) })),
    });
    this.loading.set(false);
    this.outOfDate.set(false);
  }

  /** The server refuses changes to a fight that has ended, and a restart replaces every adversary. */
  private dropChangesThatCannotBeSaved(shown: EncounterRunResponse, answer: EncounterRunResponse): void {
    const gone = shown.adversaries.filter(row => !answer.adversaries.some(({ id }) => id === row.id));
    const unsavedNotes = this.withUnsavedNote(gone);
    const isEnded = answer.status === 'COMPLETED';
    const isRestarted = gone.length > 0 && gone.length === shown.adversaries.length;

    const lostRows = this.giveUp(gone, ALL_PARTS);
    // A typed note stays in its box, so that the GM can still copy it.
    const lostMarks = isEnded && this.giveUp(answer.adversaries, MARKS);
    const lost = lostRows || lostMarks ? ' What you changed after that was not saved.' : '';

    if (isEnded && shown.status === 'ACTIVE') {
      this.notice.set({ text: `This fight was ended somewhere else.${lost}`, unsavedNotes });
    } else if (isRestarted) {
      this.notice.set({ text: `This fight was restarted somewhere else.${lost}`, unsavedNotes });
    }
  }

  private onLoadFailed(error: unknown): void {
    const shown = this.shownRun();
    if (!shown) {
      this.loadFailed.set(true);
      this.loading.set(false);
    } else if (error instanceof HttpErrorResponse && [403, 404].includes(error.status)) {
      this.notice.set({
        text: 'This fight was deleted, or you can no longer open it.',
        unsavedNotes: this.withUnsavedNote(shown.adversaries),
      });
      this.giveUp(shown.adversaries, ALL_PARTS);
      this.shownRun.set(null);
    } else {
      this.outOfDate.set(true);
    }
  }

  private reset(runId: number, run: EncounterRunResponse | null): void {
    this.runId = runId;
    this.shownRun.set(run);
    this.loading.set(run === null);
    this.loadFailed.set(false);
    this.outOfDate.set(false);
    this.notice.set(null);
    this.failedKeys.set(new Set());
  }

  private findRow(rowId: number): EncounterRunAdversaryResponse | undefined {
    return this.shownRun()?.adversaries.find(row => row.id === rowId);
  }

  private failedParts(rowId: number): FightPart[] {
    return ALL_PARTS.filter(part => this.failedKeys().has(keyOf(rowId, part)));
  }

  private unsavedParts(rowId: number): FightPart[] {
    return ALL_PARTS.filter(part => this.saves.isUnsaved(keyOf(rowId, part)));
  }

  private unsavedValues(rowId: number): UpdateEncounterRunAdversaryRequest {
    const row = this.findRow(rowId);
    return row ? Object.assign({}, ...this.unsavedParts(rowId).map(part => VALUES_OF[part](row))) : {};
  }

  private withUnsavedNote(rows: EncounterRunAdversaryResponse[]): EncounterRunAdversaryResponse[] {
    return rows.filter(row => row.note && this.saves.isUnsaved(keyOf(row.id, 'note')));
  }

  /** Lets the server's values show again. Returns whether there was anything to give up. */
  private giveUp(rows: EncounterRunAdversaryResponse[], parts: readonly FightPart[]): boolean {
    const keys = rows
      .flatMap(row => parts.map(part => keyOf(row.id, part)))
      .filter(key => this.saves.isUnsaved(key));

    keys.forEach(key => {
      this.saves.giveUp(key);
      this.setFailed(key, false);
    });
    return keys.length > 0;
  }

  private setFailed(key: string, failed: boolean): void {
    this.failedKeys.update(keys => {
      const next = new Set(keys);
      if (failed) next.add(key);
      else next.delete(key);
      return next;
    });
  }
}

/** Refused, or no answer in time. Loading the fight again shows whether it ended or restarted. */
function mayHaveChangedElsewhere(error: unknown): boolean {
  return error instanceof TimeoutError || (error instanceof HttpErrorResponse && [400, 403, 404].includes(error.status));
}
