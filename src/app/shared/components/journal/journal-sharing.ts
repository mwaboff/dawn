import { HttpErrorResponse } from '@angular/common/http';
import { Signal, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { EMPTY, Observable, concat } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
import { GmJournalIndex, GmJournalPage, JournalAudience, JournalAudienceChange, JournalAudienceState } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { SaveQueue } from '../../utils/save-queue';
import { isFor, isSameAudience } from './audience/audience-changes';
import { SharingContext, describeSharing, nameOnPage, withAudiences } from './audience/describe-sharing';
import { JournalLive } from './journal-live.service';
import { JournalPlace } from './journal-place';
import { JournalStore } from './journal-store.service';

/** A line about who sees what now. */
export interface SharingMessage {
  readonly text: string;
  readonly undo?: Sharing;
  /** Goes only when more is known: something is on its way, or it is not known whether it arrived. */
  readonly stays?: 'waiting' | 'notKnown';
}

/** Something that was shared or hidden: the things it was about, and all that the server changed for it. */
interface Sharing {
  /** With the audiences of any time: those that count are in the changes. */
  readonly page: GmJournalPage;
  readonly ids: readonly string[];
  readonly changes: readonly JournalAudienceChange[];
}

/** What a save did to who sees what. */
export interface SavedAudiences {
  /** The parts whose audience the GM chose in the editor, as they were sent. */
  readonly chosen: readonly { readonly id: string; readonly audience: JournalAudience }[];
  readonly changes: readonly JournalAudienceChange[];
  /** An earlier save without an answer had arrived already, so the changes are not all there is. */
  readonly isRepeat: boolean;
}

/** A change without a good answer. The server may have made it. */
interface Doubt {
  readonly page: GmJournalPage;
  readonly ids: readonly string[];
  readonly wasRefused: boolean;
  /** Whether the page looks as if it had arrived. */
  readonly hasArrived: (now: GmJournalPage) => boolean;
  readonly failedText: string;
}

/**
 * Gives pages and parts to players and takes them back, for one Journal view. Nothing on screen changes before
 * the server has answered. After a failure nobody can say who sees the page until it has been loaded again, and
 * that is what the screen says then. Make it in a field of the view.
 */
export class JournalSharing {
  private readonly store = inject(JournalStore);
  private readonly journal = inject(JournalService);
  private readonly live = inject(JournalLive);
  private readonly authService = inject(AuthService);
  private readonly userId = this.authService.user()?.id;
  /** All changes of this Journal, in the order they were made. */
  readonly saves = new SaveQueue(() => EMPTY, () => this.authService.user()?.id === this.userId);

  /** What is on its way, by the id of the thing. Null for an "Undo". */
  private readonly pending = signal<ReadonlyMap<string, { readonly pageId: string; readonly audience: JournalAudience | null }>>(new Map());
  private readonly doubts = signal<readonly Doubt[]>([]);
  /** Pages of which nobody can say who sees them. */
  readonly doubtful = computed(() => this.doubts().map(({ page }) => page.id));
  private readonly checking = new Set<string>();
  /** Goes as soon as the GM goes elsewhere, and with it "Undo": who knows what they write or open there. */
  readonly message = linkedSignal<unknown, SharingMessage | null>({ source: () => this.place.at(), computation: () => null });
  /** The window that shows the message itself, because it lies in front of the view. */
  readonly hasWindow = signal(false);
  private readonly context = computed<SharingContext>(() => ({ players: this.index()?.players ?? [], pages: this.index()?.pages ?? [] }));

  constructor(private readonly campaignId: Signal<number>, private readonly index: Signal<GmJournalIndex | null>, private readonly place: JournalPlace) {
    effect(() => {
      // Each answer is a new object: the server can be reached again.
      if (this.live.status()) untracked(() => this.check());
    });
  }

  /** Whether an answer may change who sees a thing. A page can open with a part, and parts follow their page. */
  isSaving(id: string, pageId: string): boolean {
    const pending = this.pending();
    return pending.has(id) || pending.has(pageId) || (id === pageId && [...pending.values()].some(other => other.pageId === pageId));
  }

  /** Who a thing is to be for, while that is on its way. */
  wanted(id: string): JournalAudience | null {
    return this.pending().get(id)?.audience ?? null;
  }

  isInDoubt(pageId: string): boolean {
    return this.doubtful().includes(pageId);
  }

  /**
   * @param id of the page, or of something on it
   * @param opensPage whoever a part is for gets its page too, with nothing else on it
   */
  share(page: GmJournalPage, id: string, wanted: JournalAudience, opensPage = id !== page.id): void {
    // A new object, so that this change can be told from the next one.
    const audience = { ...wanted };
    const key = `audience of ${id}`;
    this.message.set(null);
    this.setPending([id], page.id, audience);
    const isLatest = () => this.pending().get(id)?.audience === audience;
    this.saves.addLatest(key, this.journal.setAudience(this.campaignId(), { type: id === page.id ? 'PAGE' : 'PART', id, audience, openPage: opensPage })).subscribe({
      next: change => {
        if (isLatest()) this.setSettled([id]);
        this.onChanged({ page, ids: [id], changes: [change] });
      },
      error: (error: unknown) => {
        // A newer one is waiting, which says all of it again.
        if (!isLatest()) return;
        this.saves.giveUp(key);
        this.setSettled([id]);
        this.onFailed(error, {
          page, ids: [id], failedText: `Couldn’t save who sees ${nameOnPage(page, id)}.`,
          hasArrived: now => isSameAudience(audienceOf(now, id), audience),
        });
      },
    });
  }

  /**
   * Says who got something to see with a save. A save never opens the page, so parts for players who don't have
   * it are given to them now.
   */
  afterSave(page: GmJournalPage, { chosen, changes, isRepeat }: SavedAudiences): void {
    const ids = chosen.map(({ id }) => id);
    const closed = chosen.filter(({ audience }) => audience.kind === 'SOME' && audience.userIds.some(id => !isFor(page.audience, id)));
    if (closed.length === 0) {
      if (ids.length > 0) this.onSaved(page, ids, changes, isRepeat);
      return;
    }
    const closedIds = closed.map(({ id }) => id);
    this.setPending(closedIds, page.id, null);
    this.inTurn(closed.map(({ id, audience }) => this.journal.setAudience(this.campaignId(), { type: 'PART', id, audience, openPage: true })), {
      done: opened => {
        this.setSettled(closedIds);
        this.onSaved(page, ids, [...changes, ...opened], isRepeat);
      },
      failed: error => {
        this.setSettled(closedIds);
        this.onFailed(error, {
          page, ids: closedIds,
          failedText: `The page is saved, but not who sees ${closed.length > 1 ? 'its parts' : nameOnPage(page, closedIds[0])}.`,
          hasArrived: now => closed.every(({ id, audience }) => audience.kind === 'SOME'
            && audience.userIds.every(userId => isFor(now.audience, userId) && isFor(audienceOf(now, id), userId))),
        });
      },
    });
  }

  undo(): void {
    const undo = this.message()?.undo;
    if (!undo) return;
    const { page, ids, changes } = undo;
    this.message.set({ text: 'Undoing', stays: 'waiting' });
    this.setPending(ids, page.id, null);
    this.inTurn([...changes].reverse().map(change => this.journal.undoAudience(this.campaignId(), change)), {
      done: undone => {
        this.setSettled(ids);
        this.onChanged({ page, ids, changes: undone }, { isUndo: true });
      },
      failed: (error, undone) => {
        this.setSettled(ids);
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.store.showAudiences(undone.flatMap(({ now }) => now));
          const what = undone.length > 0 ? 'Only a part of this was undone' : 'Not undone';
          this.message.set({ text: `${what}: this page was changed in the meantime.` });
          return;
        }
        const wanted = changes.flatMap(({ before }) => before).filter(({ id }, i, all) => all.findIndex(other => other.id === id) === i);
        this.onFailed(error, {
          page, ids, failedText: 'Not undone.', hasArrived: now => wanted.every(({ id, audience }) => isSameAudience(audienceOf(now, id), audience)),
        });
      },
    });
  }

  /** Asks the server who sees the pages that are in doubt. */
  check(): void {
    new Set(this.doubtful()).forEach(pageId => {
      if (this.checking.has(pageId)) return;
      this.checking.add(pageId);
      this.saves.add(this.journal.getGmPage(this.campaignId(), pageId)).subscribe({
        next: now => {
          this.checking.delete(pageId);
          this.onChecked(now);
        },
        error: (error: unknown) => {
          this.checking.delete(pageId);
          if (!(error instanceof HttpErrorResponse) || error.status !== 404) {
            this.message.set({ text: `No answer. It isn’t known who sees ${this.namesInDoubt(pageId)} now.`, stays: 'notKnown' });
            this.live.checkSoon();
            return;
          }
          // The page is gone, and the view says so once the lists are here.
          this.doubts.update(doubts => doubts.filter(({ page }) => page.id !== pageId));
          this.message.set(null);
          this.store.reload();
        },
      });
    });
  }

  private onSaved(page: GmJournalPage, ids: readonly string[], changes: readonly JournalAudienceChange[], isRepeat: boolean): void {
    this.onChanged({ page, ids, changes }, { isRepeat, isSave: true });
  }

  private onChanged(sharing: Sharing, { isUndo = false, isRepeat = false, isSave = false } = {}): void {
    const { page, ids, changes } = sharing;
    const known = this.latest(page);
    const now = withAudiences(known, changes.flatMap(change => change.now));
    // What a repeated save did the first time is not among its changes.
    const before = isRepeat
      ? withAudiences(known, ids.map((id): JournalAudienceState => ({ type: 'PART', id, audience: { kind: 'GM' } })))
      : withAudiences(known, [...changes].reverse().flatMap(change => change.before));
    this.store.showAudiences(changes.flatMap(change => change.now));

    const told = describeSharing(before, now, ids, this.context());
    // A save says by itself what it hid. And "Undo" twice in a row must not give back what was just taken.
    const isToldAnyway = isSave && !told?.isWider;
    const canUndo = !isRepeat && (!isUndo || told?.isWider);
    this.message.set(told && !isToldAnyway ? { text: told.text, undo: canUndo ? sharing : undefined } : null);
  }

  private onFailed(error: unknown, doubt: Omit<Doubt, 'wasRefused'>): void {
    const wasRefused = error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500;
    this.doubts.update(doubts => [...doubts, { ...doubt, wasRefused }]);
    this.check();
  }

  private onChecked(now: GmJournalPage): void {
    const doubts = this.doubts().filter(({ page }) => page.id === now.id);
    this.doubts.update(all => all.filter(doubt => !doubts.includes(doubt)));
    this.store.showSaved(now, false);
    const doubt = doubts.at(-1);
    if (!doubt) return;
    if (doubt.hasArrived(now)) {
      const told = describeSharing(doubt.page, now, doubt.ids, this.context());
      this.message.set(told && { text: told.text });
      return;
    }
    const isAsBefore = doubt.ids.every(id => isSameAudience(audienceOf(now, id), audienceOf(doubt.page, id)));
    this.message.set({ text: doubt.wasRefused && isAsBefore ? `${doubt.failedText} Nothing has changed.` : doubt.failedText });
  }

  private namesInDoubt(pageId: string): string {
    const names = new Set(this.doubts().filter(({ page }) => page.id === pageId).flatMap(({ page, ids }) => ids.map(id => nameOnPage(page, id))));
    return names.size === 1 ? [...names][0] : 'this page';
  }

  /** One after the other. After a failure the rest is not sent. */
  private inTurn(
    requests: readonly Observable<JournalAudienceChange>[],
    { done, failed }: { done: (changes: JournalAudienceChange[]) => void; failed: (error: unknown, before: JournalAudienceChange[]) => void },
  ): void {
    const changes: JournalAudienceChange[] = [];
    concat(...requests.map(request$ => this.saves.add(request$))).subscribe({
      next: change => changes.push(change),
      complete: () => done(changes),
      error: (error: unknown) => failed(error, changes),
    });
  }

  /** The page as it is on screen, if it is still open. */
  private latest(page: GmJournalPage): GmJournalPage {
    const open = this.store.page();
    return open?.id === page.id && 'version' in open ? open : page;
  }

  private setPending(ids: readonly string[], pageId: string, audience: JournalAudience | null): void {
    this.pending.update(pending => new Map([...pending, ...ids.map(id => [id, { pageId, audience }] as const)]));
  }

  private setSettled(ids: readonly string[]): void {
    this.pending.update(pending => new Map([...pending].filter(([id]) => !ids.includes(id))));
  }
}

function audienceOf(page: GmJournalPage, id: string): JournalAudience {
  if (id === page.id) return page.audience;
  return [...page.parts, ...page.lines].find(thing => thing.id === id)?.audience ?? { kind: 'GM' };
}
