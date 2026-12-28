import { computed, signal } from '@angular/core';
import { EMPTY, Observable, defer, of, switchMap, tap } from 'rxjs';

import { EditJournalLineRequest, GmJournalAddedLine, GmJournalLine, JournalAudienceChange } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { isGone, isRefusedForGood } from '../../../utils/http-error.utils';
import { SaveQueue } from '../../../utils/save-queue';
import { EVERYONE } from '../audience/audience-changes';
import { asStored } from '../page-editor/page-form';
import { isReadersChanged } from '../readers-changed';
import { WaitingLine } from './line-drafts.service';
import { ChangedElsewhere, NO_LONGER_LIVE, READERS_CHANGED, refusalOf } from './line-errors';

const PAUSE_MS = 400;
/** Whoever types without a pause is read this often. */
const LONGEST_MS = 1500;
const TRY_AGAIN_MS = 2000;

/** Why a line that was live here doesn't go on. With `ended`, the server has all of its text. */
export type TakenAway = 'deleted' | 'changed' | 'ended';

/** What a live line needs from outside. */
export interface LiveLineTools {
  readonly campaignId: number;
  readonly journal: JournalService;
  readonly saves: SaveQueue;
  /** Keeps on the device what the server doesn't have. Null once it has all of it. */
  readonly keep: (line: WaitingLine | null) => void;
  /** Nothing more goes out from here. Others may see it now than the screen shows. */
  readonly onEnded: (line: LiveLine) => void;
  /** The server has it now, and everyone sees it. This can come after the end. */
  readonly onStarted: (line: LiveLine) => void;
  /**
   * It doesn't go on here, because of what happened somewhere else.
   *
   * @param now the line, if the page doesn't show it like that yet
   */
  readonly onTaken: (line: LiveLine, why: TakenAway, now?: GmJournalLine) => void;
}

/**
 * The one line that everyone reads while the GM types it, from its first letter to "Done".
 *
 * Only one request is on its way at a time, always with the whole text of that moment. After `finish` nothing more
 * goes out from here, not even what was waiting its turn. The same goes for a line that the server says is not live
 * any more: what is typed then waits for the end.
 */
export class LiveLine {
  private readonly typed = signal('');
  readonly text = this.typed.asReadonly();
  private readonly stored = signal<GmJournalLine | null>(null);
  /** The server's last word about it. Null until it has it. */
  readonly answer = this.stored.asReadonly();
  /** Why the last text didn't reach the server. Empty if there was no answer. */
  readonly problem = signal<string | null>(null);
  readonly id = computed(() => this.stored()?.id);
  private readonly ending = signal<string | null>(null);
  /** Why it isn't live any more though the GM didn't end it: it was hidden or ended somewhere else, or another line is live now. */
  readonly whyEnded = this.ending.asReadonly();
  readonly hasEnded = computed(() => this.ending() !== null);
  /** What everyone was given with it, for "Undo". */
  change: JournalAudienceChange | null = null;
  /** The number of its last change that was answered. */
  step = 0;

  /** The last text that went out. It may have arrived even if there was no answer. */
  private sent: string | null = null;
  /** All that went out since the last answer. */
  private unanswered: readonly string[] = [];
  private wasShown = false;
  private isSending = false;
  private isOver = false;
  private unsentSince: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(readonly key: string, readonly pageId: string, private readonly tools: LiveLineTools) {}

  type(text: string): void {
    this.typed.set(text);
    this.unsentSince ??= Date.now();
    this.keep();
    this.sendSoon();
  }

  /** Without waiting for a pause, for when the page goes out of sight. */
  sendTyped(): void {
    if (this.unsentSince !== null) this.send();
  }

  /**
   * The page was loaded again. That the line isn't live there doesn't say that it has ended: after a pause it is live
   * again with the next letter.
   *
   * @param shown undefined if it isn't there. That counts only once it was: the page can be older than the line
   * @param whyEnded what else on the page says that it has, or null
   */
  hear(shown: GmJournalLine | undefined, whyEnded: string | null): void {
    if (this.isOver) return;
    if (!shown) {
      if (this.wasShown) this.giveUp('deleted');
      return;
    }
    this.wasShown = true;
    if (this.isFromElsewhere(shown)) this.onChanged(shown.text);
    else if (whyEnded === null || this.hasEnded()) return;
    else if (isSameText(shown.text, this.typed())) this.giveUp('ended');
    else {
      this.ending.set(whyEnded);
      this.keep();
    }
  }

  /** @returns what is left to do to end it, or null if nobody has read anything of it */
  finish(): WaitingLine | null {
    this.isOver = true;
    clearTimeout(this.timer);
    return this.rest();
  }

  private keep(): void {
    const rest = this.rest();
    this.tools.keep(rest && { ...rest, isLive: true });
  }

  /**
   * All that is left of it once nobody writes it any more, on whatever way that happens. If it has ended before, everyone
   * was only to get this with "Done", so it has a `problem` and never goes out by itself.
   */
  private rest(): WaitingLine | null {
    const [stored, text] = [this.stored(), this.typed()];
    const line = {
      key: this.key, pageId: this.pageId, at: Date.now(), text, audience: stored?.audience ?? EVERYONE, problem: this.ending() ?? undefined,
      lineId: stored?.id, readers: stored?.readers, step: this.step + 1, ownTexts: this.ownTexts(), sentTo: !stored && this.sent !== null ? 'ALL' as const : undefined,
    };
    if (text.trim()) return line;
    return this.sent === null ? null : { ...line, text: this.sent, isDeleted: true, problem: undefined };
  }

  private sendSoon(): void {
    clearTimeout(this.timer);
    if (!this.canSend() || this.unsentSince === null) return;
    // The first letter goes at once: only with it do the players know.
    const wait = this.sent === null ? 0 : Math.min(PAUSE_MS, this.unsentSince + LONGEST_MS - Date.now());
    if (wait > 0) this.timer = setTimeout(() => this.send(), wait);
    else this.send();
  }

  private canSend(): boolean {
    return !this.isOver && !this.isSending && !this.hasEnded();
  }

  private send(): void {
    clearTimeout(this.timer);
    if (!this.canSend()) return;
    this.isSending = true;
    this.tools.saves.add(defer(() => this.request())).subscribe({
      error: (error: unknown) => {
        this.isSending = false;
        if (!this.isOver) this.onFailed(error);
      },
      complete: () => {
        this.isSending = false;
        this.problem.set(null);
        if (this.isOver) return;
        if (this.unsentSince === null) this.tools.keep(null);
        else if (this.hasEnded()) this.keep();
        else this.sendSoon();
      },
    });
  }

  /** What there is to send when its turn comes. */
  private request(): Observable<unknown> {
    const { journal, campaignId } = this.tools;
    const [text, stored] = [this.typed(), this.stored()];
    if (this.isOver) return EMPTY;
    this.unsentSince = null;
    if (!stored && !text.trim()) return EMPTY;
    const ownTexts = this.ownTexts();
    this.sent = text;
    this.unanswered = [...this.unanswered.filter(other => other !== text), text];
    if (stored) return writeLine(journal, campaignId, stored.id, { text, live: true, step: this.step + 1, readers: stored.readers ?? '' }, ownTexts).pipe(tap(line => {
      this.onAnswer(line);
      if (!line.live) this.end(NO_LONGER_LIVE);
    }));
    return journal.addLine(campaignId, { text, audience: { kind: 'ALL' }, live: true, key: this.key }).pipe(tap(added => this.onAdded(added)));
  }

  private ownTexts(): readonly string[] {
    const stored = this.stored();
    return stored ? [stored.text, ...this.unanswered] : this.unanswered;
  }

  private isFromElsewhere(line: GmJournalLine): boolean {
    return line.step > this.step && !isOneOf(this.ownTexts(), line.text);
  }

  private onAdded({ line, change }: GmJournalAddedLine): void {
    if (this.isFromElsewhere(line)) throw new ChangedElsewhere(line);
    this.change = change;
    this.onAnswer(line);
    if (line.audience.kind !== 'ALL') this.end(NO_LONGER_LIVE);
    // A request that had arrived before is answered with the text of then.
    if (!isSameText(line.text, this.sent ?? '')) this.unsentSince ??= Date.now();
    this.tools.onStarted(this);
  }

  private onAnswer(line: GmJournalLine): void {
    this.step = line.step;
    this.unanswered = [];
    this.stored.set(line);
  }

  private end(why: string): void {
    if (this.isOver) return;
    this.ending.set(why);
    this.tools.onEnded(this);
  }

  /** The other text stays, and what was typed here is not part of the line any more. */
  private onChanged(other: string, now?: GmJournalLine): void {
    this.giveUp(isSameText(this.typed(), other) ? 'ended' : 'changed', now);
  }

  private giveUp(why: TakenAway, now?: GmJournalLine): void {
    this.isOver = true;
    clearTimeout(this.timer);
    // Without a text there is nothing to keep.
    this.tools.onTaken(this, this.typed().trim() ? why : 'ended', now);
  }

  private onFailed(error: unknown): void {
    if (error instanceof ChangedElsewhere) {
      this.onChanged(error.line.text, error.line);
      return;
    }
    if (this.id() && isGone(error)) {
      this.giveUp('deleted');
      return;
    }
    this.unsentSince ??= Date.now();
    // Nothing goes out any more before the GM has seen who gets it now.
    if (isReadersChanged(error)) {
      this.end(READERS_CHANGED);
      this.keep();
      return;
    }
    this.problem.set(isRefusedForGood(error) ? refusalOf(error) : '');
    // What was refused would be refused again, until something else is typed.
    if (!isRefusedForGood(error)) this.timer = setTimeout(() => this.send(), TRY_AGAIN_MS);
  }
}

/**
 * Every new text of a line goes through here. If its number was used already, the text goes out again with the next one.
 *
 * @param ownTexts of a line that is new, or is or was live, see `WaitingLine`. If the server has another text, this fails with
 *   `ChangedElsewhere`. Without them the new text replaces whatever is there
 */
export function writeLine(
  journal: JournalService, campaignId: number, lineId: string, request: EditJournalLineRequest, ownTexts?: readonly string[],
): Observable<GmJournalLine> {
  const send = (step: number) => journal.editLine(campaignId, lineId, { ...request, step }).pipe(tap(line => {
    if (ownTexts && !isOneOf([...ownTexts, request.text], line.text)) throw new ChangedElsewhere(line);
  }));
  // The same text can be there from a request that had no answer. Then this one did nothing, and the line may still be live.
  const mayBeFromBefore = isOneOf(ownTexts ?? [], request.text);
  const isDone = (line: GmJournalLine) => isSameText(line.text, request.text) && (!mayBeFromBefore || !!line.live === request.live);
  return send(request.step).pipe(switchMap(line => (isDone(line) ? of(line) : send(line.step + 1))));
}

export function isOneOf(texts: readonly string[], text: string): boolean {
  return texts.some(one => isSameText(one, text));
}

export function isSameText(one: string, other: string): boolean {
  return asStored(one) === asStored(other);
}
