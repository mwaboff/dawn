import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { AsyncSubject, EMPTY, Observable, TimeoutError, catchError, defer, filter, finalize, of, switchMap, tap, throwError, timeout } from 'rxjs';

import { EncounterRunService } from '../../services/encounter-run.service';
import {
  EncounterRunAdversaryResponse,
  EncounterRunConditionResponse,
  EncounterRunResponse,
  UpdateEncounterRunAdversaryRequest,
} from '../../models/encounter-run-api.model';
import { isEditedSince } from '../../utils/encounter-edits.utils';
import { fightName } from '../../utils/fight-name.utils';
import { ANSWER_TIMEOUT_MS, SaveQueue } from '../../utils/save-queue';
import { nameInFight } from './adversary-names';
import { ReopenRefused, isRefused } from './fight-refusals';
import { rosterOf } from './roster';
import { RosterChange, RosterChanges } from './roster-changes';
import { SpotlightPayments } from './spotlight-payments';

type Field = keyof UpdateEncounterRunAdversaryRequest | 'condition';

/** A value the GM set that the server has not confirmed yet. */
interface Change {
  readonly rowId: number;
  readonly field: Field;
  /** For a condition, whether the adversary has it. */
  readonly value: string | number | boolean;
  /** Which condition. */
  readonly condition?: string;
  readonly state: 'typing' | 'saving' | 'failed';
}

type FightChange = 'ending' | 'reopening' | 'restarting';

export const UNCONFIRMED_TEXT: Record<FightChange, string> = {
  ending: "Couldn't reach the server, so it isn't known whether the fight ended.",
  reopening: "Couldn't reach the server, so it isn't known whether the fight was reopened.",
  restarting: "Couldn't reach the server, so it isn't known whether the fight was restarted.",
};

/** Something the GM has to know about the fight as a whole. */
export interface FightNotice {
  readonly text: string;
  /** Notes that can no longer be saved, for the GM to copy. */
  readonly unsavedNotes: readonly { readonly name: string; readonly note: string }[];
}

const LABELS: Record<keyof UpdateEncounterRunAdversaryRequest, string> = {
  hitPointsMarked: 'HP',
  isDefeated: 'Defeated',
  stressMarked: 'Stress',
  tokens: 'Tokens',
  note: 'Note',
  spotlightsTaken: 'Spotlight',
};
const FIELDS = Object.keys(LABELS) as (keyof UpdateEncounterRunAdversaryRequest)[];

const TYPING_PAUSE_MS = 500;

/** What the dice showed for the attack of a row, for the GM to read. */
export interface AttackRoll {
  readonly total: string;
  readonly text: string;
  /** The last roll to hit was a natural 20, so the damage is critical. */
  readonly isCritical: boolean;
}

/**
 * One fight: what the server last said, and on top of it the GM's changes that are not saved yet.
 * An answer always carries the whole fight. A change stays on screen until it is saved or given up,
 * also when saving fails.
 *
 * Each value is saved on its own, so that it never carries another one that is out of date here.
 */
export class FightState {
  private readonly answer = signal<EncounterRunResponse | null>(null);
  /** On the clock of `performance.now()`. */
  private answeredAt = 0;
  private readonly changes = signal<readonly Change[]>([]);

  readonly run = computed(() => {
    const answer = this.answer();
    return answer && this.withUnsaved(answer);
  });
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  /** The fight is on screen, but the last attempt to load it again failed. */
  readonly outOfDate = signal(false);
  readonly signedOut = signal(false);
  readonly notice = signal<FightNotice | null>(null);
  /** What is happening to the fight as a whole. Until it is done, it takes no other changes. */
  readonly underway = signal<FightChange | null>(null);
  /** The server can't be reached, so it is not known whether this has happened. */
  readonly unconfirmed = signal<FightChange | null>(null);

  /** The GM ended the fight and went on to something else, and then a change before the end could not be saved. */
  readonly endCalledOff = signal(false);
  /** The GM pressed Start, and got a fight that was in progress already: what to say about it, or nothing. */
  readonly earlierText = signal('');

  /** What could not be saved, by adversary, such as "Stress" and "Note". */
  readonly failedLabels = computed(() => labelsOf(this.failedChanges()));
  /** The same for the GM to read, such as "Grub (Stress, Note), Wolf (HP) in Mill cellar". Empty if nothing failed. */
  readonly failedText = computed(() => this.textOf(this.failedChanges()));

  readonly payments = new SpotlightPayments();
  private readonly attackRolls = signal<ReadonlyMap<number, AttackRoll>>(new Map());
  /** The last one of each row in this GM turn. Kept here, so that a natural 20 outlives a look at something else. */
  readonly lastAttackRolls = this.attackRolls.asReadonly();
  readonly rosterChanges = new RosterChanges();
  /** The row of the adversary that joined last. The view reads it when the window for adding closes. */
  newestId: number | null = null;

  /**
   * Everything about this fight goes through here, in order. That includes loading it: an answer
   * from beside the queue could bring values from before the last save.
   */
  readonly saves: SaveQueue;
  private readonly typingTimers = new Map<number, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly runId: number,
    private readonly runService: EncounterRunService,
    isSameUser: () => boolean,
  ) {
    this.saves = new SaveQueue(() => EMPTY, isSameUser);
  }

  /**
   * The fight as a list of fights should show it.
   *
   * @param listed what the list was told about this fight
   * @param askedAt when the list was asked for, on the clock of `performance.now()`
   */
  latest(listed: EncounterRunResponse, askedAt: number): EncounterRunResponse {
    const answer = this.answer();
    return this.withUnsaved(answer && this.answeredAt >= askedAt ? answer : listed);
  }

  load(): void {
    if (!this.answer()) {
      this.loading.set(true);
      this.loadFailed.set(false);
    }
    this.saves.addLatest('load', this.runService.getRun(this.runId)).subscribe({
      next: run => this.fill(run),
      error: (error: unknown) => this.onLoadFailed(error),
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
    values: (row: EncounterRunAdversaryResponse) => UpdateEncounterRunAdversaryRequest,
  ): EncounterRunAdversaryResponse | undefined {
    const row = this.findRow(rowId);
    if (!row) return undefined;

    const changed = values(row);
    for (const field of FIELDS) {
      const value = changed[field];
      if (value !== undefined && value !== row[field]) this.save({ rowId, field, value, state: 'saving' });
    }
    return this.findRow(rowId);
  }

  /** Puts a condition on an adversary, or takes it off. */
  setCondition(rowId: number, condition: string, isOn: boolean): void {
    this.save({ rowId, field: 'condition', condition, value: isOn, state: 'saving' });
  }

  /**
   * Brings an adversary into the fight, once or several times. It shows when the server has it.
   *
   * Sent as a press: the ones waiting behind one that fails are not sent, and the fight is loaded before
   * anything else goes out. So it is clear which of them arrived.
   *
   * @param actsNow if they get a row of their own, it counts as acted, without costing Fear
   */
  add({ id: adversaryId, name }: { readonly id: number; readonly name: string }, count: number, actsNow: boolean): void {
    const key = this.rosterChanges.start({ kind: 'add', id: adversaryId, name, count, actsNow });
    const request$ = defer(() => {
      this.rosterChanges.update(key, { before: new Set(this.answer()?.adversaries.map(row => row.id)) });
      return this.runService.addAdversary(this.runId, { adversaryId, count });
    });

    this.saves.addPress(request$, () => this.lookForAdded(key)).subscribe({
      next: run => this.fill(run, [], key),
      error: (error: unknown) => {
        if (isSignedOut(error)) this.signedOut.set(true);
        // One that was sent may have arrived all the same, and `lookForAdded` finds out.
        else if (this.rosterChanges.find(key)?.before) return;
        this.rosterChanges.update(key, { state: 'failed' });
      },
    });
  }

  /** Takes an adversary out of the fight for good. It stays on screen until the server has done it. */
  remove(rowId: number): void {
    if (!this.findRow(rowId) || this.rosterChanges.isRemoving(rowId)) return;
    const name = nameInFight(this.run()!.adversaries, rowId);
    const key = this.rosterChanges.start({ kind: 'remove', id: rowId, name, count: 1 });
    let isUnreachable = false;
    this.request(
      this.runService.removeAdversary(this.runId, rowId),
      run => !run.adversaries.some(({ id }) => id === rowId),
      () => (isUnreachable = true),
    ).subscribe({
      next: run => this.fill(run),
      error: () => this.rosterChanges.update(key, { state: isUnreachable ? 'unknown' : 'failed' }),
    });
  }

  keepAttackRoll(rowId: number, roll: AttackRoll): void {
    this.attackRolls.update(all => new Map(all).set(rowId, roll));
  }

  /**
   * Ends the GM turn: nobody has been in the spotlight. One request clears all of them, also those that
   * another GM set and that are not on screen here. If it fails, each one can be saved again on its own.
   */
  endTurn(): void {
    const cleared = (this.run()?.adversaries ?? []).filter(row => row.spotlightsTaken > 0)
      .map(({ id }): Change => ({ rowId: id, field: 'spotlightsTaken', value: 0, state: 'saving' }));
    cleared.forEach(change => this.put(change));
    this.forgetTurn();
    this.saves.add(this.runService.endGmTurn(this.runId)).subscribe({
      next: run => this.onSaved(cleared, run),
      error: (error: unknown) => this.onSaveFailed(cleared, error),
    });
  }

  /** Keeps a note from the first key on, and saves it when the GM pauses. */
  typeNote(rowId: number, note: string): void {
    this.put({ rowId, field: 'note', value: note, state: 'typing' });
    clearTimeout(this.typingTimers.get(rowId));
    this.typingTimers.set(rowId, setTimeout(() => this.saveNote(rowId), TYPING_PAUSE_MS));
  }

  /** Saves a note without waiting for the pause. */
  saveNote(rowId: number): void {
    clearTimeout(this.typingTimers.get(rowId));
    this.changes()
      .filter(change => change.rowId === rowId && change.state === 'typing')
      .forEach(change => this.save({ ...change, state: 'saving' }));
  }

  /** Saves every note without waiting for the pause. */
  saveNotes(): void {
    this.changes().forEach(change => this.saveNote(change.rowId));
  }

  /** Sends an adversary's failed changes again. */
  retry(rowId: number): void {
    this.failedChanges()
      .filter(change => change.rowId === rowId)
      .forEach(change => this.save({ ...change, state: 'saving' }));
  }

  /**
   * Ends the fight, once every change before it has been saved or has failed.
   *
   * @param mayEnd is asked at that moment, because only then it is known what failed.
   */
  end(mayEnd: () => boolean | Promise<boolean>): Observable<EncounterRunResponse> {
    this.saveNotes();
    return this.changeFight('ending', this.saves.add(of(null)).pipe(
      switchMap(() => {
        const answer = mayEnd();
        return typeof answer === 'boolean' ? of(answer) : answer;
      }),
      filter(yes => yes),
      switchMap(() => this.changeAll('ending', this.runService.completeRun(this.runId), run => run.status === 'COMPLETED')),
      // Not before: if the fight goes on, so do the changes that were not saved.
      tap(() => this.giveUpFailedChanges()),
    ));
  }

  /** Takes up a fight that has ended, with every mark it had. Fails with {@link ReopenRefused} if the server doesn't allow it. */
  reopen(): Observable<EncounterRunResponse> {
    const reopened$ = this.changeAll('reopening', this.runService.reopenRun(this.runId), run => run.status === 'ACTIVE');
    return this.changeFight('reopening', reopened$.pipe(
      tap(() => this.notice.set(null)),
      catchError((error: unknown) => this.explainRefusedReopen(error)),
    ));
  }

  /**
   * Starts the same fight over. Every mark and note is lost, saved or not.
   *
   * @param listed what is known about a fight that may never have been opened here
   */
  restart(listed?: EncounterRunResponse): Observable<EncounterRunResponse> {
    const before = this.answer() ?? listed;
    const restarted$ = this.changeAll(
      'restarting',
      this.runService.resetRun(this.runId),
      run => run.status === 'ACTIVE' && before !== undefined && isRestarted(before, run),
    );
    return this.changeFight('restarting', restarted$.pipe(tap(() => this.giveUpEverything())));
  }

  /**
   * Call it with the answer to Start. The server doesn't say whether the fight is new, but a new one has no marks.
   * One without marks looks as the GM expects, unless the encounter was edited since.
   *
   * @param editedAt when the encounter was last edited
   */
  checkForEarlierMarks(started: EncounterRunResponse, editedAt?: string): void {
    this.earlierText.set(earlierFightText(started, isEditedSince(started, editedAt)));
  }

  hasFailedChanges(): boolean {
    return this.failedChanges().length > 0;
  }

  hasUnsavedChanges(): boolean {
    return this.changes().length > 0 || this.sendingRoster().length > 0;
  }

  /** True while something is being typed, waiting or on its way. */
  isSaving(): boolean {
    return this.underway() !== null || this.sendingRoster().length > 0 || this.changes().some(change => change.state !== 'failed');
  }

  /** Like {@link failedText}, with everything that is still being saved. */
  unsavedText(): string {
    const name = fightName(this.run() ?? {});
    const roster = this.sendingRoster().map(change => `${change.kind === 'add' ? 'adding' : 'removing'} ${change.name} in ${name}`);
    return [this.textOf(this.changes()), ...roster].filter(Boolean).join('; ');
  }

  /** For a GM who leaves although something could not be saved. */
  giveUpFailedChanges(): void {
    this.giveUp(this.failedChanges());
  }

  /** For a GM who agreed to give up what has failed by now, but may stay. Call the result once they have left. */
  giveUpFailedChangesLater(): () => void {
    const agreed = this.failedChanges();
    return () => this.giveUp(agreed.filter(change => this.changes().includes(change)));
  }

  giveUpEverything(): void {
    this.giveUp(this.changes());
    this.rosterChanges.clear();
  }

  /** Carries on when the GM leaves the view, so that this fight is up to date when it is opened again. */
  private changeFight(underway: FightChange, changed$: Observable<EncounterRunResponse>): Observable<EncounterRunResponse> {
    const result = new AsyncSubject<EncounterRunResponse>();
    this.underway.set(underway);
    this.unconfirmed.set(null);
    this.endCalledOff.set(false);
    changed$.pipe(
      tap(run => {
        this.earlierText.set('');
        this.show(run);
      }),
      finalize(() => this.underway.set(null)),
    ).subscribe(result);
    return result;
  }

  /** A {@link request} to end, reopen or restart the fight. */
  private changeAll(
    change: FightChange,
    request$: Observable<EncounterRunResponse>,
    hasHappened: (run: EncounterRunResponse) => boolean,
  ): Observable<EncounterRunResponse> {
    return this.request(request$, hasHappened, () => this.unconfirmed.set(change));
  }

  /** Loads the fight after an add without a good answer, before the next request goes out. */
  private lookForAdded(key: number): Observable<unknown> {
    return this.runService.getRun(this.runId).pipe(
      timeout(ANSWER_TIMEOUT_MS),
      tap(run => {
        this.fill(run);
        // Still on the list, so the fight doesn't have it.
        this.rosterChanges.update(key, { state: 'failed' });
      }),
      catchError((error: unknown) => {
        this.onLoadFailed(error);
        this.rosterChanges.update(key, { state: 'unknown' });
        return of(null);
      }),
    );
  }

  /** @param brought everyone the server added just now, of this and of other presses */
  private onAdded(ids: readonly number[], brought: ReadonlySet<number>, actsNow: boolean): void {
    const row = rosterOf(this.run()?.adversaries ?? []).find(({ creatures }) => creatures.some(({ id }) => id === ids[0]));
    if (!row) return;
    this.newestId = row.id;
    // Only a row of their own: who was in a row already has acted or hasn't, and that stays.
    if (!actsNow || row.spotlightsTaken > 0 || !row.creatures.every(({ id }) => brought.has(id))) return;
    this.change(ids[0], () => ({ spotlightsTaken: 1 }));
    this.payments.add(row.id, undefined);
  }

  private sendingRoster(): readonly RosterChange[] {
    return this.rosterChanges.all().filter(({ state }) => state === 'sending');
  }

  /**
   * Sends a request that must not simply be sent again. When it fails, the fight is loaded again: it may
   * have happened all the same, or another GM may have done it first.
   */
  private request(
    request$: Observable<EncounterRunResponse>,
    hasHappened: (run: EncounterRunResponse) => boolean,
    onUnreachable: () => void,
  ): Observable<EncounterRunResponse> {
    return this.saves.add(request$).pipe(catchError((error: unknown) => {
      if (isSignedOut(error)) {
        this.signedOut.set(true);
        return throwError(() => error);
      }

      return this.saves.add(this.runService.getRun(this.runId)).pipe(
        catchError((loadError: unknown) => {
          this.onLoadFailed(loadError);
          if (!isGone(loadError)) onUnreachable();
          return throwError(() => error);
        }),
        tap(run => {
          if (hasHappened(run)) return;
          this.fill(run);
          throw error;
        }),
      );
    }));
  }

  /** Looks for the usual reason, another fight of the same encounter in the same place. */
  private explainRefusedReopen(error: unknown): Observable<never> {
    const run = this.run();
    if (!run || !isRefused(error) || this.unconfirmed()) return throwError(() => error);

    const { encounterId, campaignId } = run;
    return this.runService.getRuns({ status: 'ACTIVE', campaignId }).pipe(
      timeout(ANSWER_TIMEOUT_MS),
      catchError(() => throwError(() => error)),
      switchMap(runs => {
        const other = runs.find(each => each.encounterId === encounterId && each.campaignId === campaignId);
        const text = other
          ? `${fightName(run)} already has another fight in progress, so this one can't be reopened.`
          : `${fightName(run)} can't be reopened. The encounter was deleted, or its campaign has ended.`;
        return throwError(() => new ReopenRefused(text, other));
      }),
    );
  }

  private save(change: Change): void {
    this.put(change);
    this.saves.addLatest(keyOf(change), this.requestFor(change)).subscribe({
      next: run => this.onSaved([change], run),
      error: (error: unknown) => this.onSaveFailed([change], error),
    });
  }

  private onSaved(saved: readonly Change[], run: EncounterRunResponse): void {
    this.changes.update(changes => changes.filter(change => !saved.includes(change)));
    this.fill(run, saved);
  }

  private onSaveFailed(failed: readonly Change[], error: unknown): void {
    // A newer change to the same value has its own answer coming.
    const latest = failed.filter(change => this.changes().includes(change));
    if (latest.length === 0) return;
    latest.forEach(change => this.put({ ...change, state: 'failed' }));
    if (isSignedOut(error)) this.signedOut.set(true);
    if (mayHaveChangedElsewhere(error)) this.load();
  }

  private requestFor({ rowId, field, value, condition }: Change): Observable<EncounterRunResponse> {
    if (condition === undefined) return this.runService.updateAdversary(this.runId, rowId, { [field]: value });
    if (value) return this.runService.addCondition(this.runId, rowId, condition);
    return this.removeCondition(rowId, condition);
  }

  /** The server gives a condition its id, so the answer to adding it may have to be loaded first. */
  private removeCondition(rowId: number, condition: string): Observable<EncounterRunResponse> {
    const idIn = (run: EncounterRunResponse | null) => run?.adversaries.find(({ id }) => id === rowId)?.conditions.find(isNamed(condition))?.id;
    return defer(() => {
      const id = idIn(this.answer());
      if (id !== undefined) return this.runService.removeCondition(this.runId, rowId, id);
      return this.runService.getRun(this.runId).pipe(switchMap(run => {
        const loadedId = idIn(run);
        return loadedId === undefined ? of(run) : this.runService.removeCondition(this.runId, rowId, loadedId);
      }));
    });
  }

  /** @param saved the changes that this is the answer to */
  private fill(answer: EncounterRunResponse, saved: readonly Change[] = [], added?: number): void {
    const before = this.answer();
    // What the GM removed here is no restart, and not the work of somebody else.
    const others = before && { ...before, adversaries: before.adversaries.filter(({ id }) => !this.rosterChanges.wasRemoved(id)) };
    const isTurnChanged = others && this.isTurnChangedElsewhere(others, answer, saved);
    if (others) this.explain(others, answer);
    if (isTurnChanged) this.forgetTurn();
    const done = this.rosterChanges.settle(answer, added);
    done.filter(({ change }) => change.kind === 'remove').forEach(({ change }) => this.forget(change.id, answer));

    // A save whose answer got lost may have arrived all the same.
    this.giveUp(this.failedChanges().filter(change =>
      answer.adversaries.some(row => row.id === change.rowId && isIn(row, change)),
    ), answer);
    this.show(answer);
    const brought = new Set(done.flatMap(each => each.brought));
    done.filter(({ change }) => change.kind === 'add').forEach(each => this.onAdded(each.brought, brought, !!each.change.actsNow));
  }

  private forgetTurn(): void {
    this.payments.clear();
    this.attackRolls.set(new Map());
  }

  /** Drops what was not saved for an adversary the GM has removed, and says so if Fear comes back with that. */
  private forget(rowId: number, answer: EncounterRunResponse): void {
    const lost = this.changes().filter(change => change.rowId === rowId);
    const returnedFear = this.giveUp(lost, answer);
    if (returnedFear > 0) this.notice.set(this.noticeAbout(`${returnedFear} Fear came back, because the spotlight it paid for was not saved.`, [], 0));
  }

  private show(answer: EncounterRunResponse): void {
    this.answeredAt = performance.now();
    this.answer.set(answer);
    this.loading.set(false);
    this.outOfDate.set(false);
    this.signedOut.set(false);
    this.unconfirmed.set(null);
  }

  /**
   * Whether somebody else ended the GM turn or took a spotlight back: some adversary has fewer than it had,
   * and not because of a change made here. What was paid here is then no longer known to belong to a spotlight.
   */
  private isTurnChangedElsewhere(before: EncounterRunResponse, answer: EncounterRunResponse, saved: readonly Change[]): boolean {
    const own = [...this.changes(), ...saved].filter(({ field }) => field === 'spotlightsTaken');
    return isRestarted(before, answer) || before.adversaries.some(({ id, spotlightsTaken }) => {
      const expected = Math.min(spotlightsTaken, ...own.filter(({ rowId }) => rowId === id).map(({ value }) => Number(value)));
      return (spotlightsIn(answer, id) ?? expected) < expected;
    });
  }

  /** The server takes no marks in a fight that has ended. */
  private explain(before: EncounterRunResponse, answer: EncounterRunResponse): void {
    const gone = before.adversaries.filter(row => !answer.adversaries.some(({ id }) => id === row.id));
    const hasEnded = answer.status === 'COMPLETED';

    // After an end, a typed note stays in its box, where the GM can still copy it.
    const lost = this.changes().filter(({ rowId, field }) =>
      gone.some(row => row.id === rowId) || (hasEnded && field !== 'note'),
    );

    const by = (change: FightChange) => (this.unconfirmed() === change ? '' : ' somewhere else');
    let text = '';
    if (hasEnded && before.status === 'ACTIVE') text = `This fight was ended${by('ending')}.`;
    else if (hasEnded && lost.length > 0) text = 'This fight has ended.';
    else if (isRestarted(before, answer)) text = `This fight was restarted${by('restarting')}.`;
    else if (gone.length > 0) text = 'An adversary was removed somewhere else.';

    if (hasEnded || isRestarted(before, answer)) this.earlierText.set('');
    const returnedFear = this.giveUp(lost, answer);
    if (text) this.notice.set(this.noticeAbout(text, lost, returnedFear));
    else if (before.status === 'COMPLETED' && !hasEnded) this.notice.set(null);
  }

  private onLoadFailed(error: unknown): void {
    this.loading.set(false);
    if (isGone(error)) {
      const lost = this.changes();
      const returnedFear = this.giveUp(lost);
      this.rosterChanges.clear();
      this.notice.set(this.noticeAbout('This fight was deleted, or you can no longer open it.', lost, returnedFear));
      this.answer.set(null);
    } else if (!this.answer()) {
      this.loadFailed.set(true);
    } else {
      this.outOfDate.set(true);
    }
  }

  private noticeAbout(text: string, lost: readonly Change[], returnedFear: number): FightNotice {
    return {
      text: [
        text,
        lost.length > 0 && 'What you changed after that was not saved.',
        returnedFear > 0 && `${returnedFear} Fear came back, because the spotlight it paid for was not saved.`,
      ].filter(Boolean).join(' '),
      unsavedNotes: lost.flatMap(({ rowId, field, value }) => {
        const row = this.findRow(rowId);
        return row && field === 'note' && value ? [{ name: nameInFight(this.run()?.adversaries ?? [], row.id), note: String(value) }] : [];
      }),
    };
  }

  private textOf(changes: readonly Change[]): string {
    const run = this.run();
    const labels = labelsOf(changes);
    if (!run || labels.size === 0) return '';

    const names = [...run.adversaries]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .filter(row => labels.has(row.id))
      .map(row => `${nameInFight(run.adversaries, row.id)} (${labels.get(row.id)?.join(', ')})`);
    return `${names.join(', ')} in ${fightName(run)}`;
  }

  private withUnsaved(run: EncounterRunResponse): EncounterRunResponse {
    return { ...run, adversaries: run.adversaries.map(row => this.withChanges(row)) };
  }

  private withChanges(row: EncounterRunAdversaryResponse): EncounterRunAdversaryResponse {
    const changes = this.changes().filter(change => change.rowId === row.id);
    return changes.length > 0 ? changes.reduce(withChange, row) : row;
  }

  private findRow(rowId: number): EncounterRunAdversaryResponse | undefined {
    return this.run()?.adversaries.find(row => row.id === rowId);
  }

  private failedChanges(): readonly Change[] {
    return this.changes().filter(change => change.state === 'failed');
  }

  /**
   * Lets the server's value show again. A save that is still waiting is not sent. The Fear that was paid for
   * a spotlight the server never had comes back.
   *
   * @param answer the newest one, if it isn't on screen yet
   * @returns how much Fear came back
   */
  private giveUp(lost: readonly Change[], answer = this.answer()): number {
    const payments = lost.filter(({ field }) => field === 'spotlightsTaken').flatMap(({ rowId, value }) => {
      const saved = Math.max(spotlightsIn(this.answer(), rowId) ?? 0, spotlightsIn(answer, rowId) ?? 0);
      return this.payments.remove(rowId, Number(value) - saved);
    });
    for (const change of lost) {
      this.saves.giveUp(keyOf(change));
      if (change.state === 'typing') clearTimeout(this.typingTimers.get(change.rowId));
    }
    this.changes.update(changes => changes.filter(change => !lost.includes(change)));
    return this.payments.returnFear(payments);
  }

  /** Takes the place of an earlier change to the same value. */
  private put(change: Change): void {
    this.changes.update(changes => [...changes.filter(other => keyOf(other) !== keyOf(change)), change]);
  }
}

function spotlightsIn(run: EncounterRunResponse | null, rowId: number): number | undefined {
  return run?.adversaries.find(({ id }) => id === rowId)?.spotlightsTaken;
}

function labelsOf(changes: readonly Change[]): Map<number, string[]> {
  const labels = new Map<number, string[]>();
  for (const { rowId, field, condition = '' } of changes) {
    labels.set(rowId, [...(labels.get(rowId) ?? []), field === 'condition' ? condition : LABELS[field]]);
  }
  return labels;
}

function keyOf({ rowId, field, condition = '' }: Change): string {
  return `${rowId}-${field}-${condition.toLowerCase()}`;
}

function withChange(row: EncounterRunAdversaryResponse, { field, value, condition }: Change): EncounterRunAdversaryResponse {
  if (condition === undefined) return { ...row, [field]: value };
  if (value) return row.conditions.some(isNamed(condition)) ? row : { ...row, conditions: [...row.conditions, { id: 0, name: condition }] };
  return { ...row, conditions: row.conditions.filter(other => !isNamed(condition)(other)) };
}

/** Whether the server has this change. */
function isIn(row: EncounterRunAdversaryResponse, { field, value, condition = '' }: Change): boolean {
  return (field === 'condition' ? row.conditions.some(isNamed(condition)) : (row[field] ?? '')) === value;
}

/** The server doesn't tell upper and lower case apart either. */
function isNamed(condition: string): (other: EncounterRunConditionResponse) => boolean {
  return ({ name }) => name?.toLowerCase() === condition.toLowerCase();
}

/** A restart replaces every adversary. */
function isRestarted(before: EncounterRunResponse, after: EncounterRunResponse): boolean {
  return before.adversaries.length > 0
    && !before.adversaries.some(row => after.adversaries.some(({ id }) => id === row.id));
}

function hasMarks(row: EncounterRunAdversaryResponse): boolean {
  return row.hitPointsMarked > 0 || row.stressMarked > 0 || row.tokens > 0 || row.isDefeated || !!row.note
    || row.spotlightsTaken > 0 || row.conditions.length > 0;
}

function earlierFightText(run: EncounterRunResponse, lacksChanges: boolean): string {
  const isMarked = run.adversaries.some(hasMarks);
  if (!isMarked && !lacksChanges) return '';
  const marks = isMarked ? ', so its marks are still here' : '';
  return `This fight was already in progress${marks}.${lacksChanges ? " It doesn't have your latest changes." : ''}`;
}

/** Deleted, or no longer this user's to see. */
function isGone(error: unknown): boolean {
  return error instanceof HttpErrorResponse && [403, 404].includes(error.status);
}

function isSignedOut(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 401;
}

/** Refused, or no answer in time. Loading the fight again shows whether it ended or restarted. */
function mayHaveChangedElsewhere(error: unknown): boolean {
  return error instanceof TimeoutError || (error instanceof HttpErrorResponse && [400, 403, 404].includes(error.status));
}
