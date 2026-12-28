import { DOCUMENT } from '@angular/common';
import { DestroyRef, Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { defer, fromEvent } from 'rxjs';

import { GmJournalIndex, GmJournalLine, GmJournalPage, JournalAudience, JournalAudienceChange } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { ChangeKeeper, UnsavedChanges } from '../../../services/unsaved-changes.service';
import { EVERYONE, GM_ONLY } from '../audience/audience-changes';
import { partReaders } from '../audience/part-readers';
import { runningSession } from '../journal-contents';
import { JournalSharing } from '../journal-sharing';
import { JournalStore } from '../journal-store.service';
import { LineDrafts, WaitingLine } from './line-drafts.service';
import { DELETED, NO_LONGER_LIVE, READERS_CHANGED } from './line-errors';
import { LiveLine, TakenAway, isSameText } from './live-line';
import { SettledLine, WaitingLines, asNew } from './waiting-lines';

/**
 * How a line that is written live stands. `notSent`: the players don't have the last of it. `ended`: nobody reads along
 * any more, and what is typed waits for "Done".
 */
export type LiveState = 'live' | 'notSent' | 'ended';

/** A line as the GM sees it in the list: the server's, or what they have made of it since. */
export interface GmLine {
  readonly key: string;
  readonly text: string;
  /** Null for one that the server doesn't have. */
  readonly stored: GmJournalLine | null;
  readonly waiting: WaitingLine | null;
  /** It is not saved, and nobody is trying at the moment. */
  readonly isStuck: boolean;
  /** Everyone reads along while it is written. */
  readonly isLive: boolean;
  /** Written here, in the field. It is in the list only while that is away. */
  readonly isInField: boolean;
}

/**
 * What the GM writes while a session runs: the field for the next line, the one line that can be live, and changes to
 * the lines that are there. Whatever is typed is on the device until the server has it. Make it in a field of the view.
 */
export class SessionWriting implements ChangeKeeper {
  private readonly store = inject(JournalStore);
  private readonly journal = inject(JournalService);
  private readonly drafts = inject(LineDrafts);
  private readonly page = this.store.gmPage;
  /** Also while its page is not open. */
  private readonly runningId = computed(() => {
    const index = this.index();
    return this.session()?.id ?? (index && runningSession(index)?.id) ?? null;
  });
  private readonly lines: WaitingLines;
  /** What everyone was given with a line that was live, until the end of it is saved. */
  private readonly given = new Map<string, JournalAudienceChange>();
  private isGone = false;
  private isFinishing = false;

  private readonly liveLine = signal<LiveLine | null>(null);
  readonly isLive = computed(() => this.liveLine() !== null);
  readonly liveState = computed<LiveState>(() => {
    const line = this.liveLine();
    if (line?.hasEnded()) return 'ended';
    return line?.problem() === null ? 'live' : 'notSent';
  });
  /** Who sees the line that was live, as the screen has to say before "Done". Null until the page is here that shows it. */
  readonly leftWith = computed<JournalAudience | null>(() => {
    const [line, session] = [this.liveLine(), this.session()];
    const shown = this.shownLine(line?.id());
    if (!line || !session || !shown) return null;
    const isFromBefore = line.whyEnded() === READERS_CHANGED && shown.readers === line.answer()?.readers;
    return isFromBefore ? null : partReaders(session.audience, shown.audience);
  });
  readonly liveProblem = computed(() => this.liveLine()?.problem() ?? '');
  /** What stands in the field. */
  readonly text = computed(() => this.liveLine()?.text() ?? this.drafts.field(this.campaignId()));
  /** What happened somewhere else to the line that was live, while its text is in the field for that reason. */
  readonly takenAway = signal<Exclude<TakenAway, 'ended'> | null>(null);
  readonly edited = computed(() => this.drafts.edited(this.campaignId()));
  /** How many lines were written here since the view was opened. */
  readonly written = signal(0);
  /** New lines that no session takes, because none is running. */
  readonly leftOver = computed(() => (this.mayWrite() && this.index() && !this.runningId() ? this.lines.all().filter(({ lineId }) => !lineId) : []));

  /**
   * @param session the page of the running session, while it is on screen for the GM to write on. When it goes, a line
   *   that is live ends
   */
  constructor(
    private readonly campaignId: Signal<number>,
    private readonly mayWrite: Signal<boolean>,
    private readonly index: Signal<GmJournalIndex | null>,
    private readonly session: Signal<GmJournalPage | null>,
    private readonly sharing: JournalSharing,
  ) {
    this.lines = new WaitingLines(campaignId, mayWrite, this.runningId, sharing.saves, (line, settled) => this.onSettled(line, settled));
    inject(UnsavedChanges).watch(this);
    inject(DestroyRef).onDestroy(() => {
      this.isGone = true;
      this.endLive();
    });
    effect(() => {
      const [line, id] = [this.liveLine(), this.session()?.id];
      if (line && line.pageId !== id) untracked(() => this.endLive());
    });
    effect(() => {
      const [line, session] = [this.liveLine(), this.session()];
      const shown = this.shownLine(line?.id());
      if (line && session?.id === line.pageId) untracked(() => line.hear(shown, shown ? whyEnded(session, shown) : null));
    });
    effect(() => {
      const [page, edited] = [this.page(), this.edited()];
      if (page && edited?.pageId === page.id && mayWrite()) untracked(() => this.keepEdited(page));
    });
    this.watchLeaving();
  }

  type(text: string): void {
    this.takenAway.set(null);
    const line = this.liveLine();
    if (line) line.type(text);
    else this.drafts.setField(this.campaignId(), text);
  }

  /** Makes a line of what is in the field. */
  add(to: 'GM' | 'ALL'): void {
    const [session, text] = [this.session(), this.text()];
    if (!session || this.isLive() || !text.trim()) return;
    this.beginLine();
    const audience = to === 'ALL' ? EVERYONE : GM_ONLY;
    // The field last: between the two the text stands twice on the device rather than nowhere.
    this.lines.add({ key: this.drafts.newKey(), pageId: session.id, at: Date.now(), text, audience, step: 1, ownTexts: [] });
    this.drafts.setField(this.campaignId(), '');
    this.written.update(count => count + 1);
  }

  /** From now on everyone reads what is typed. Only from an empty field, so that nothing typed before goes out with it. */
  startLive(): void {
    const session = this.session();
    if (!session || this.isLive() || this.text().trim()) return;
    this.beginLine();
    const [campaignId, key] = [this.campaignId(), this.drafts.newKey()];
    this.drafts.setField(campaignId, '');
    this.liveLine.set(new LiveLine(key, session.id, {
      campaignId, journal: this.journal, saves: this.sharing.saves,
      keep: line => (line ? this.drafts.put(campaignId, line) : this.drafts.remove(campaignId, key)),
      onEnded: line => this.onLiveEnded(line),
      onStarted: line => this.onLiveStarted(line),
      onTaken: (line, why, now) => this.onLiveTaken(line, why, now),
    }));
  }

  /**
   * What was typed stays as an ordinary line. Without any text there is none.
   *
   * @param isDone the GM has tapped "Done". If the line had ended before, only that brings the rest to those who are shown
   */
  endLive(isDone = false): void {
    const line = this.liveLine();
    if (!line) return;
    const isAgreed = isDone && line.hasEnded() && this.leftWith() !== null;
    this.liveLine.set(null);
    this.written.update(count => count + 1);
    const rest = line.finish();
    if (rest) this.lines.add(isAgreed ? { ...this.asShown(rest), problem: undefined } : rest);
    else this.drafts.remove(this.campaignId(), line.key);
  }

  /** Lines that aren't saved, and nobody is trying at the moment. */
  readonly stuck = computed(() => {
    const [live, edited] = [this.liveLine()?.key, this.edited()?.key];
    return this.lines.all().filter(line => line.key !== live && line.key !== edited && this.lines.isStuck(line));
  });

  /** The lines of a session in their order, with everything that the server doesn't have yet. Tracked like a signal. */
  linesOf(page: GmJournalPage): GmLine[] {
    const live = this.liveLine();
    const waiting = this.lines.all().filter(line => line.key !== live?.key);
    const row = (key: string, stored: GmJournalLine | null, line: WaitingLine | null): GmLine => ({
      key: line?.key ?? key, text: line && !line.isDeleted ? line.text : stored?.text ?? line!.text, stored, waiting: line, isStuck: line !== null && this.lines.isStuck(line),
      isLive: stored?.live === true && !line, isInField: false,
    });
    const ofField = (stored: GmJournalLine): GmLine => ({ ...row(stored.id, stored, null), text: live!.text(), isLive: !live!.hasEnded(), isInField: true });
    const isNew = ({ lineId, pageId }: WaitingLine) => (lineId ? pageId === page.id && !page.lines.some(({ id }) => id === lineId) : page.session?.running);
    const news = waiting.filter(isNew);
    // One that arrived without an answer is among the last on the page by now. It is not two lines.
    const latest = page.lines.slice(-news.length);
    const twins = new Set(news.filter(({ sentTo, lineId }) => sentTo && !lineId).map(({ text }) => latest.find(line => isSameText(line.text, text))?.id));
    const known = page.lines.filter(({ id }) => !twins.has(id) && (id !== live?.id() || this.edited()?.pageId === page.id));
    return [
      ...known.map(line => (line.id === live?.id() ? ofField(line) : row(line.id, line, waiting.find(({ lineId }) => lineId === line.id) ?? null))),
      ...news.map(line => row(line.key, null, line)),
    ];
  }

  retry(): void {
    this.lines.retry();
  }

  /** What waits goes out before whatever is saved next. */
  send(): void {
    this.lines.send();
  }

  discard(key: string): void {
    this.drafts.remove(this.campaignId(), key);
  }

  /** "Undo" goes first: it could show players a line that the GM is about to write a secret into. */
  startEditing({ key, text, stored, waiting }: Pick<GmLine, 'key' | 'text' | 'stored' | 'waiting'>, pageId: string): void {
    this.sharing.forgetUndo();
    // Who has it now is what the GM writes for. If that changes meanwhile, they hear of it before the text goes out.
    const { audience, readers } = waiting ? this.withReaders(waiting) : stored!;
    this.drafts.setEdited(this.campaignId(), { key, pageId, text, before: text, audience, readers });
  }

  typeEdited(text: string): void {
    const edited = this.edited();
    if (edited) this.drafts.setEdited(this.campaignId(), { ...edited, text });
  }

  stopEditing(): void {
    this.drafts.setEdited(this.campaignId(), null);
    this.lines.send();
  }

  /** @param to only for a new line, whose readers can still be chosen */
  saveEdited({ stored, waiting }: GmLine, to?: 'GM' | 'ALL'): void {
    const edited = this.edited();
    if (!edited?.text.trim()) return;
    const isSame = edited.text === edited.before && !to && !waiting;
    const line = waiting ? this.withReaders(waiting) : toWaiting(stored!, edited.pageId);
    const audience: JournalAudience = to ? { kind: to } : edited.audience;
    // The text before may have arrived without an answer.
    const next = line.ownTexts ? { step: line.step, ownTexts: [...line.ownTexts, line.text] } : { step: line.step + 1 };
    if (!isSame) this.lines.add({ ...line, ...next, at: Date.now(), text: edited.text, audience, readers: edited.readers, problem: undefined, isDeleted: undefined });
    this.stopEditing();
  }

  deleteEdited({ stored, waiting }: GmLine): void {
    const edited = this.edited();
    if (!edited) return;
    const line = waiting ?? toWaiting(stored!, edited.pageId);
    this.lines.add({ ...line, at: Date.now(), problem: undefined, isDeleted: true });
    this.stopEditing();
  }

  /**
   * Ends what is live and saves what stands in the field, for the GM only. Then loads the page with all of it.
   *
   * @param then is given the page, as it is on screen if it can't be loaded
   */
  finish(then: (page: GmJournalPage) => void): void {
    const session = this.session();
    if (!session || this.isFinishing) return;
    this.isFinishing = true;
    this.endLive();
    this.add('GM');
    const go = (page: GmJournalPage) => {
      this.isFinishing = false;
      if (this.session()?.id === page.id) then(page);
    };
    this.sharing.saves.add(defer(() => this.journal.getGmPage(this.campaignId(), session.id))).subscribe({ next: go, error: () => go(this.session() ?? session) });
  }

  /** Requests are counted by the Journal's own queue. */
  isSaving(): boolean {
    return false;
  }

  saveTyped(): void {
    this.endLive();
  }

  unsavedText(): string {
    return this.mayWrite() && this.drafts.hasUnkept() ? 'what you wrote in tonight’s session' : '';
  }

  /** What was said about the line before could be taken for this one. */
  private beginLine(): void {
    this.takenAway.set(null);
    if (!this.sharing.message()?.stays) this.sharing.message.set(null);
  }

  private onLiveStarted(line: LiveLine): void {
    if (line.change) {
      this.given.set(line.key, line.change);
      // The page is open for everyone with it.
      if (!this.isGone) this.store.showAudiences(line.change);
    }
    if (this.liveLine() === line) return;
    // It has ended meanwhile, and what is left to do needs to know which line it is.
    this.drafts.learn(this.campaignId(), line.key, { lineId: line.id(), step: line.step + 1, sentTo: 'ALL' });
  }

  /** The screen has to say who sees the line now. After an answer that is known, otherwise only the page says it. */
  private onLiveEnded(line: LiveLine): void {
    if (line.whyEnded() === READERS_CHANGED) this.store.reload();
    else this.store.showLine(line.pageId, line.id()!, line.answer());
  }

  /** What was done somewhere else is what the GM wants for the line. So what only this device has is ordinary text again. */
  private onLiveTaken(line: LiveLine, why: TakenAway, now?: GmJournalLine): void {
    if (this.liveLine() !== line) return;
    if (why !== 'ended') {
      this.drafts.setField(this.campaignId(), [this.drafts.field(this.campaignId()), line.text()].filter(Boolean).join('\n'));
      this.takenAway.set(why);
    }
    this.drafts.remove(this.campaignId(), line.key);
    this.liveLine.set(null);
    if (now) this.store.showLine(line.pageId, now.id, now);
  }

  private onSettled({ key, pageId, lineId }: WaitingLine, { line, changes }: SettledLine): void {
    const given = this.given.get(key);
    this.given.delete(key);
    const edited = this.edited();
    if (line && edited?.key === key) this.drafts.setEdited(this.campaignId(), { ...edited, key: line.id });
    if (this.isGone) return;
    if (line || lineId) this.store.showLine(pageId, line?.id ?? lineId!, line);
    const page = this.page();
    const all = [...(given ? [given] : []), ...changes];
    // Everyone got it to see just now, and the GM looks at it.
    if (line?.audience.kind === 'ALL' && all.length > 0 && page && page.id === this.session()?.id) this.sharing.onLineShared(page, line.id, all);
    else changes.forEach(change => this.store.showAudiences(change));
  }

  /** Once the GM has been told that others can see a line, whoever is shown for it now is meant. Until then those of before. */
  private withReaders(line: WaitingLine): WaitingLine {
    return line.problem === READERS_CHANGED ? this.asShown(line) : line;
  }

  /** For whom the screen shows the line now. One that isn't loaded stays as it was. */
  private asShown(line: WaitingLine): WaitingLine {
    const shown = this.shownLine(line.lineId);
    if (!shown) return line;
    return { ...line, audience: shown.audience, readers: shown.readers, sentTo: undefined, step: line.ownTexts ? line.step : Math.max(line.step, shown.step + 1) };
  }

  private shownLine(id: string | undefined): GmJournalLine | undefined {
    return this.page()?.lines.find(line => line.id === id);
  }

  /** What was typed into a line that was deleted somewhere else meanwhile. */
  private keepEdited(page: GmJournalPage): void {
    const edited = this.edited()!;
    if (page.lines.some(({ id }) => id === edited.key) || this.lines.all().some(({ key, lineId }) => key === edited.key || lineId === edited.key)) return;
    this.drafts.setEdited(this.campaignId(), null);
    if (edited.text !== edited.before && edited.text.trim()) this.lines.add(asNew(edited, this.drafts.newKey(), DELETED));
  }

  /**
   * The page can be gone for good without another word once it is out of sight. What is left of a live line then waits on
   * the device like any other, for the next time or another tab. Some browsers bring the page back as it was.
   */
  private watchLeaving(): void {
    const document = inject(DOCUMENT);
    const on = (target: EventTarget, type: string, act: () => void) => fromEvent(target, type).pipe(takeUntilDestroyed()).subscribe(act);
    const leave = (isLive: true | undefined) => {
      const line = this.liveLine();
      const rest = line && this.drafts.find(this.campaignId(), line.key);
      if (rest) this.drafts.put(this.campaignId(), { ...rest, isLive });
    };
    on(document, 'visibilitychange', () => document.hidden && this.liveLine()?.sendTyped());
    on(document.defaultView!, 'pagehide', () => leave(undefined));
    on(document.defaultView!, 'pageshow', () => leave(true));
  }
}

/** What on its page says that a line isn't live any more: it is not for everyone, or another one is live now. */
function whyEnded(page: GmJournalPage, line: GmJournalLine): string | null {
  if (partReaders(page.audience, line.audience).kind !== 'ALL') return READERS_CHANGED;
  return page.lines.some(({ id, live }) => live && id !== line.id) ? NO_LONGER_LIVE : null;
}

function toWaiting({ id, text, audience, readers, step }: GmJournalLine, pageId: string): WaitingLine {
  return { key: id, lineId: id, pageId, at: Date.now(), text, audience, readers, step: step + 1 };
}
