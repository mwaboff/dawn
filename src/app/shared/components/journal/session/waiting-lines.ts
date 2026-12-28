import { Signal, effect, inject, signal, untracked } from '@angular/core';
import { EMPTY, Observable, catchError, concat, concatMap, concatWith, defer, ignoreElements, map, of, switchMap, tap, throwError, timeout } from 'rxjs';

import { GmJournalLine, JournalAudienceChange, SeenStamps } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { isGone, isRefusedForGood } from '../../../utils/http-error.utils';
import { ANSWER_TIMEOUT_MS, SaveQueue } from '../../../utils/save-queue';
import { GM_ONLY, isSameAudience } from '../audience/audience-changes';
import { JournalLive } from '../journal-live.service';
import { READERS_OF_HIDDEN_PAGE, isReadersChanged } from '../readers-changed';
import { LineDrafts, WaitingLine } from './line-drafts.service';
import { CHANGED, ChangedElsewhere, DELETED, refusalOf } from './line-errors';
import { isOneOf, isSameText, writeLine } from './live-line';

/** After this long, only the GM says whether everyone still gets a line. */
const SHARED_BY_ITSELF_MS = 60_000;
/** A tab that writes live has saved its text long before. */
const LIVE_TAB_MS = 10_000;

/** What the server made of a waiting line. */
export interface SettledLine {
  /** Null if it is deleted. */
  readonly line: GmJournalLine | null;
  readonly changes: readonly JournalAudienceChange[];
}

/**
 * Brings the lines that the GM wrote, changed or deleted to the server: in order, and again after a failure as soon as
 * the server answers. They are on the device until then, for all tabs.
 *
 * Repeating is safe. A new line is known by its key, so it isn't written twice, and one that everyone was given and that
 * was hidden since stays hidden. When a line that may have arrived is hidden or deleted, it goes out once more for the
 * GM only. That shows nobody anything and says which line it is. If the first request is still on its way, it finds its
 * key taken, but only as long as the line is there: after the line is deleted the server doesn't know the key any more.
 */
export class WaitingLines {
  private readonly journal = inject(JournalService);
  private readonly drafts = inject(LineDrafts);
  private readonly live = inject(JournalLive);
  /** Those that waited when the server didn't answer. */
  private readonly failed = signal<ReadonlySet<string>>(new Set());

  /**
   * @param mayWrite otherwise nothing is sent
   * @param runningId the page of the running session, the only one that takes new lines
   * @param onSettled the server has it
   */
  constructor(
    private readonly campaignId: Signal<number>,
    private readonly mayWrite: Signal<boolean>,
    private readonly runningId: Signal<string | null>,
    private readonly saves: SaveQueue,
    private readonly onSettled: (line: WaitingLine, settled: SettledLine) => void,
  ) {
    effect(() => {
      // Each status is a new object: the server can be reached again.
      const [status] = [this.live.status(), this.runningId()];
      if (status) untracked(() => this.send());
    });
  }

  /** Those to be shown. A line that another tab is writing live is there on the page. */
  all(): WaitingLine[] {
    return this.drafts.waiting(this.campaignId()).filter(({ isLive, at }) => !isLive || Date.now() - at > LIVE_TAB_MS);
  }

  add(line: WaitingLine): void {
    this.drafts.put(this.campaignId(), line);
    this.send();
  }

  /** Whether nobody is trying to save it at the moment. */
  isStuck(line: WaitingLine): boolean {
    return this.failed().has(line.key) || !this.maySend(line);
  }

  /** Without an answer the same is sent again. What was refused waits for the GM to look at it. */
  retry(): void {
    this.failed.set(new Set());
    this.all().filter(({ problem }) => !problem).forEach(line => this.drafts.put(this.campaignId(), {
      ...line, at: Date.now(), pageId: line.lineId ? line.pageId : this.runningId() ?? line.pageId, isLive: undefined,
    }));
    this.send();
  }

  send(): void {
    if (!this.next()) return;
    this.saves.add(defer(() => this.sendNext())).subscribe({ error: () => this.onFailed() });
  }

  private next(): WaitingLine | undefined {
    return this.all().find(line => this.maySend(line));
  }

  private maySend(line: WaitingLine): boolean {
    if (!this.mayWrite() || line.problem || line.isLive || this.drafts.edited(this.campaignId())?.key === line.key) return false;
    const isFresh = line.audience.kind !== 'ALL' || line.isDeleted === true || Date.now() - line.at < SHARED_BY_ITSELF_MS;
    return isFresh && (line.lineId !== undefined || line.pageId === this.runningId());
  }

  /** One after the other, up to the first that has no answer. */
  private sendNext(): Observable<unknown> {
    const line = this.next();
    if (!line) return EMPTY;
    return this.settle(line).pipe(
      timeout(ANSWER_TIMEOUT_MS),
      tap(settled => {
        this.unmark(line.key);
        // Changed again meanwhile: the rest goes out next.
        if (settled.line && this.drafts.find(this.campaignId(), line.key)?.at !== line.at) this.learn(line, settled.line);
        else this.drafts.remove(this.campaignId(), line.key);
        this.onSettled(line, settled);
      }),
      catchError((error: unknown) => {
        if (!isRefusedForGood(error) && !(error instanceof ChangedElsewhere)) return throwError(() => error);
        this.unmark(line.key);
        this.onRefused(line, error);
        return of(null);
      }),
      concatWith(defer(() => this.sendNext())),
    );
  }

  private settle(line: WaitingLine): Observable<SettledLine> {
    if (line.lineId) return this.change(line, line.lineId, null);
    if (line.isDeleted && !line.sentTo) return of({ line: null, changes: [] });
    const to = line.isDeleted || line.audience.kind !== 'ALL' ? 'GM' : 'ALL';
    const sentTo = line.sentTo ?? to;
    this.drafts.learn(this.campaignId(), line.key, { step: line.step, sentTo });
    return this.journal.addLine(this.campaignId(), { text: line.text, audience: { kind: to }, live: false, key: line.key }).pipe(
      switchMap(({ line: stored, change }) => {
        // Its number is not learned then: a new text with the next one would replace that change.
        if (!isFromElsewhere(line, stored)) this.learn({ ...line, sentTo }, stored);
        return this.change({ ...line, sentTo, lineId: stored.id, step: Math.max(line.step, stored.step + 1) }, stored.id, stored).pipe(map(settled => ({ ...settled, changes: [change, ...settled.changes] })));
      }),
    );
  }

  /** @param stored the line as the server has it, if that is known */
  private change(line: WaitingLine, id: string, stored: GmJournalLine | null): Observable<SettledLine> {
    const [campaignId, { text, step, audience }] = [this.campaignId(), line];
    if (line.isDeleted) {
      return concat(
        this.journal.deleteLine(campaignId, id).pipe(ignoreElements(), catchError((error: unknown) => (isGone(error) ? EMPTY : throwError(() => error)))),
        of({ line: null, changes: [] }),
      );
    }
    // One that went out for everyone, and was hidden before there was an answer.
    const isToHide = audience.kind === 'GM' && line.sentTo === 'ALL' && stored?.audience.kind !== 'GM';
    // Only if the GM has changed their mind about it here. Otherwise it was hidden somewhere else.
    const isToShare = audience.kind === 'ALL' && line.sentTo === 'GM' && stored?.audience.kind !== 'ALL';
    const isWritten = stored !== null && isSameText(stored.text, text) && !stored.live;

    const setAudience = (openPage: boolean, seen: SeenStamps) => this.journal.setAudience(campaignId, { type: 'PART', id, audience, openPage, seen });
    const hidden$: Observable<JournalAudienceChange[]> = isToHide ? setAudience(false, {}).pipe(map(change => [change])) : of([]);
    const write = () => this.readersOf(line, stored).pipe(
      switchMap(readers => writeLine(this.journal, campaignId, id, { text, live: false, step, readers }, line.ownTexts)),
    );
    // Whatever its text is by now, it is deleted or hidden if the GM wants that.
    const isChanged = stored !== null && isFromElsewhere(line, stored);
    const written$ = isWritten ? of(stored) : isChanged ? throwError(() => new ChangedElsewhere(stored)) : write();
    // The page may not be loaded. Whoever has it, a line for everyone goes to all.
    const share = ({ stamp = '' }: GmJournalLine): Observable<JournalAudienceChange[]> => (isToShare ? setAudience(true, { [id]: stamp }).pipe(map(change => [change])) : of([]));
    return hidden$.pipe(
      concatMap(hiding => written$.pipe(map(written => ({ line: written, changes: hiding })))),
      concatMap(({ line: written, changes }) => share(written).pipe(map(sharing => (
        { line: isToShare ? { ...written, audience, readers: undefined, stamp: undefined } : written, changes: [...changes, ...sharing] })))),
    );
  }

  /**
   * Those that the GM thinks a line has, for the server to compare. Right after they changed them here that value isn't
   * known: then it is asked for, and the line has to be for the same players as on screen.
   *
   * @param stored the line as the server has just sent it
   */
  private readersOf({ lineId, pageId, audience, readers }: WaitingLine, stored: GmJournalLine | null): Observable<string> {
    if (audience.kind === 'GM') return of(READERS_OF_HIDDEN_PAGE);
    const known = stored?.readers ?? readers;
    if (known !== undefined) return of(known);
    return this.journal.getGmPage(this.campaignId(), pageId).pipe(map(({ lines }) => {
      const line = lines.find(({ id }) => id === lineId);
      // The server refuses what stands for nobody.
      return line?.readers !== undefined && isSameAudience(line.audience, audience) ? line.readers : 'other';
    }));
  }

  private learn({ key, sentTo }: WaitingLine, { id, step, readers, audience }: GmJournalLine): void {
    this.drafts.learn(this.campaignId(), key, { lineId: id, readers, step: step + 1, sentTo: audience.kind === 'ALL' ? 'ALL' : sentTo });
  }

  private onRefused({ key, at }: WaitingLine, error: unknown): void {
    const line = this.drafts.find(this.campaignId(), key);
    // Changed again meanwhile, so the GM hasn't heard of this yet. They have to, before that is sent.
    if (!line || (line.at !== at && !isReadersChanged(error))) return;
    const isChanged = error instanceof ChangedElsewhere;
    if (!isChanged && (!line.lineId || !isGone(error))) {
      this.drafts.put(this.campaignId(), { ...line, problem: refusalOf(error) });
      this.live.checkSoon();
      return;
    }
    // It can only be written anew, and what was deleted or replaced doesn't go to everyone again.
    this.drafts.remove(this.campaignId(), key);
    this.drafts.put(this.campaignId(), asNew(line, this.drafts.newKey(), isChanged ? CHANGED : DELETED));
    if (isChanged) this.live.checkSoon();
  }

  private onFailed(): void {
    this.failed.set(new Set(this.all().map(({ key }) => key)));
    this.live.checkSoon();
  }

  private unmark(key: string): void {
    this.failed.update(failed => new Set([...failed].filter(other => other !== key)));
  }
}

function isFromElsewhere({ ownTexts, text }: WaitingLine, stored: GmJournalLine): boolean {
  return ownTexts !== undefined && !isOneOf([...ownTexts, text], stored.text);
}

/** For the text of a line that was deleted or changed somewhere else. */
export function asNew({ pageId, text }: Pick<WaitingLine, 'pageId' | 'text'>, key: string, problem: string): WaitingLine {
  return { key, pageId, at: Date.now(), text, audience: GM_ONLY, step: 1, problem };
}
