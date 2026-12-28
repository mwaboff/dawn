import { Signal, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { Observable, concat, defer, finalize, tap, timeout } from 'rxjs';

import {
  GmJournalIndex, GmJournalPage, GmJournalPin, JournalAudience, JournalAudienceChange, JournalAudienceState, JournalPlayer, JournalTableNote, SeenStamps,
} from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { isGone, isRefused, statusOf } from '../../utils/http-error.utils';
import { ANSWER_TIMEOUT_MS } from '../../utils/save-queue';
import { EVERYONE, GM_ONLY, compareReaders, forBoth, isFor, isSameAudience, onlyFor } from './audience/audience-changes';
import { SharingContext, atStart, audienceIn, audienceOf, describeSharing, nameOfRecap, nameOnPage, readersOf, seenOn, statesOn, thingsOn, typeOn, withAudiences, withChange } from './audience/describe-sharing';
import { Unsure } from './audience/part-readers';
import { JournalLive } from './journal-live.service';
import { JournalPlace } from './journal-place';
import { JournalStore } from './journal-store.service';
import { quoted } from './quoted';
import { isNotAsSeen } from './readers-changed';
import { GameTable } from './table/game-table.service';

const HAS_CHANGED = 'changed in the meantime. Check it, then share again.';
const NOT_SHARED = `Not shared: this has ${HAS_CHANGED}`;

/** A line about who sees what now. */
export interface SharingMessage {
  readonly text: string;
  /** What links give away. An open window says that itself. */
  readonly warnings?: readonly string[];
  readonly undo?: Sharing;
  /** What nobody but the GM sees yet, for a button that gives it to everyone. Stays until they do something. */
  readonly offer?: Offer;
  /** Goes only when more is known: something is on its way, or it is not known whether it arrived. */
  readonly stays?: 'waiting' | 'notKnown';
  /** The page that is on the table by these words. They go when it isn't any more, or may not be. */
  readonly onTable?: string;
}

/** Parts of a page that only the GM sees, and what they are called together. */
interface Offer {
  readonly page: GmJournalPage;
  readonly ids: readonly string[];
  readonly name: string;
  /** What belongs to them too and was given to everyone already, by a try that failed halfway. */
  readonly given: readonly string[];
}

/** Something that was shared or hidden: the things it was about, and all that the server changed for it. */
interface Sharing {
  /** Of all the things together, if they have one. */
  readonly name?: string;
  /** With the audiences of any time: those that count are in the changes. */
  readonly page: GmJournalPage;
  readonly ids: readonly string[];
  readonly changes: readonly JournalAudienceChange[];
}

export interface ChosenAudience {
  readonly id: string;
  readonly audience: JournalAudience;
  /** Who couldn't read it when they were ticked. Only they get its page too. */
  readonly givenTo: readonly number[];
}

/** What a save did to who sees what. */
export interface SavedAudiences {
  /** The parts whose audience the GM chose in the editor, as they were sent. */
  readonly chosen: readonly ChosenAudience[];
  readonly changes: readonly JournalAudienceChange[];
  /** An earlier save had no answer, so the changes may not be all there is. */
  readonly isRepeat: boolean;
}

/** One thing the GM did, from the tap until all of it is answered. Only it takes itself out of the list. */
class Underway {
  readonly changes: JournalAudienceChange[] = [];
  /** Those that the GM had moved right before, once the server has them there. */
  readonly movedPins: { before: GmJournalPin; now: GmJournalPin }[] = [];
  /** For boxes that are ticked one after the other: who they add up to. Only this is sent next. */
  readonly ticks = signal<JournalAudience | null>(null);

  /** @param ids what gets another audience. Null if it can be anything on the page */
  constructor(readonly pageId: string, readonly ids: readonly string[] | null, readonly moment: object) {}

  /** Who sees a page depends on all that is on it, and who sees a part on its page. */
  touches(pageId: string, id: string): boolean {
    return this.pageId === pageId && (id === pageId || !this.ids || this.ids.includes(id) || this.ids.includes(pageId));
  }
}

/** A change without a good answer. The server may have made it. */
interface Doubt {
  readonly pageId: string;
  readonly name: string;
  /** What there is to say, or to do, once the server has sent the page. */
  readonly settle: (now: GmJournalPage) => SharingMessage | null;
}

/**
 * Gives pages, parts and pins to players and takes them back, for one Journal view. Nothing on screen changes before
 * the server has answered: until then `unsure` says that who sees something is being saved, and after a failure
 * that it is not known, until the page has been loaded again. Make it in a field of the view.
 *
 * The way of one change:
 * 1. It is sent, and is `underway`. Meanwhile the GM can't change who sees anything else on its page. Only boxes can be ticked further:
 *    `ticks` is who they add up to, and if that is not what was sent, it goes out with the answer.
 * 2. The server answers. What it says is shown, and `message` tells the GM, with "Undo".
 * 3. Or it refuses, or doesn't answer. Then the change is one of the `doubts`, and `check` loads its page, again and again until
 *    the server can be reached. What became of the change is told by the page as it is then.
 *
 * "Undo" is offered only if the GM has stayed where they were from the tap to the answer: while `moment` is the same object.
 */
export class JournalSharing {
  private readonly store = inject(JournalStore);
  private readonly journal = inject(JournalService);
  private readonly live = inject(JournalLive);
  readonly table = inject(GameTable);
  /** All changes of this Journal, in the order they were made. */
  readonly saves = this.table.saves;

  private readonly underway = signal<readonly Underway[]>([]);
  private readonly doubts = signal<readonly Doubt[]>([]);
  private readonly checking = new Set<string>();
  /** The IDs of pins that the screen shows elsewhere than the server has them. Set by whoever moves them. */
  unsavedPins: () => Iterable<string> = () => [];
  /** The pages of which the last answer about who sees them may not be true any more. */
  readonly unsurePages = computed<ReadonlyMap<string, Unsure>>(() => new Map([
    ...this.doubts().map(({ pageId }) => [pageId, 'notKnown'] as const),
    ...this.underway().map(({ pageId }) => [pageId, 'saving'] as const),
  ]));
  /** Goes as soon as the GM goes elsewhere, and with it "Undo": who knows what they write or open there. */
  readonly message = linkedSignal<unknown, SharingMessage | null>({ source: () => this.place.at(), computation: () => null });
  /** Empty, and only compared: another one after each step to another place or into the editor. What began before can't be undone from there. */
  private readonly moment = linkedSignal<unknown, object>({ source: () => this.place.at(), computation: () => ({}) });
  /** The windows that show the message themselves, because they lie in front of the view, and an open map. Only the last one does. */
  readonly windows = signal<readonly object[]>([]);
  private readonly context = computed<SharingContext>(() => ({ players: this.index()?.players ?? [], pages: this.index()?.pages ?? [] }));

  constructor(private readonly campaignId: Signal<number>, private readonly index: Signal<GmJournalIndex | null>, private readonly place: JournalPlace) {
    effect(() => {
      // Each answer is a new object: the server can be reached again.
      if (this.live.status()) untracked(() => this.check());
    });
    effect(() => {
      // "Stop" is also beside the tabs, and on the GM's other devices.
      const shown = this.table.isStopping() ? null : this.table.shown()?.pageId;
      untracked(() => this.message.update(message => (message?.onTable && message.onTable !== shown ? null : message)));
    });
    effect(() => {
      // Given to somebody on another device, or deleted there.
      const [offer, page] = [this.message()?.offer, this.store.gmPage()];
      if (offer && page?.id === offer.page.id && !isStillOpen(offer, page)) untracked(() => this.message.set(null));
    });
  }

  /** Why the last answer about who sees the page, or something on it, is not to be trusted now. */
  unsure(pageId: string, id = pageId): Unsure | null {
    if (this.underway().some(change => change.touches(pageId, id))) return 'saving';
    return this.isInDoubt(pageId) ? 'notKnown' : null;
  }

  /** Whether a choice can be made: nothing about the page is on its way or in doubt. */
  isFree(pageId: string): boolean {
    return !this.unsurePages().has(pageId);
  }

  /** Who the boxes ticked last add up to, while that is on its way. */
  ticks(id: string): JournalAudience | null {
    return this.ticking(id)?.ticks() ?? null;
  }

  /** Whether a box can be ticked: as with `isFree`, or right after another box of the same thing. */
  canTick(pageId: string, id: string): boolean {
    if (this.isFree(pageId)) return true;
    const ticking = this.ticking(id);
    return !this.isInDoubt(pageId) && ticking !== undefined && this.underway().every(change => change === ticking || change.pageId !== pageId);
  }

  /** @param opensPage whoever a part or pin is for gets its page too, with nothing else on it */
  choose(page: GmJournalPage, id: string, audience: JournalAudience, opensPage = false): void {
    if (this.isFree(page.id)) this.send(this.begin(page.id, [id]), page, id, audience, opensPage);
  }

  /**
   * For a box beside a player. While another one is on its way it only counts as a wish: the last wish goes out
   * with the answer, so that nobody gets something who was ticked and taken off again meanwhile.
   *
   * @param audience all who are ticked now
   */
  tick(page: GmJournalPage, id: string, audience: JournalAudience): void {
    if (!this.canTick(page.id, id)) return;
    const ticking = this.ticking(id);
    if (ticking) {
      ticking.ticks.set(audience);
      return;
    }
    const change = this.begin(page.id, [id]);
    change.ticks.set(audience);
    this.sendTicks(change, page, id);
  }

  /**
   * Puts a page on the table, where everyone sees it.
   *
   * @param page as it was on the screen when the GM chose this
   * @param shares the GM was asked and gives it to everyone with that. Without it the server refuses a page
   *   that not everyone has
   * @param askAgain when what the GM was told is not true any more. Gets the page as it is now, and returns
   *   whether it has asked
   */
  show(page: GmJournalPage, shares: boolean, askAgain?: (now: GmJournalPage) => boolean): void {
    if (!this.isFree(page.id)) return;
    const moment = this.moment();
    // Otherwise who sees the page is as sure as before.
    const change = shares ? this.begin(page.id, [page.id]) : null;
    if (!this.message()?.stays) this.message.set(null);
    this.table.show(this.campaignId(), page.id, change ? () => this.seenBefore(change, page) : undefined).subscribe({
      next: ({ change: answer }) => {
        if (change) this.end(change);
        this.onChanged({ page, ids: [page.id], changes: [answer] }, moment);
        // With who can see it now there is enough to read.
        if (!this.message()) this.tellShown(page, moment);
      },
      error: (error: unknown) => {
        if (change) this.end(change);
        // First, so that it is known by the time the page is here.
        const check$ = this.table.check(this.campaignId());
        if (!change && !isRefused(error)) {
          this.tellIfShown(page, check$, moment);
          return;
        }
        check$.subscribe({ error: () => undefined });
        this.onFailed(error, {
          page, ids: [page.id], failedText: `Couldn’t show ${quoted(page.title)}.`, hasArrived: () => this.table.shown()?.pageId === page.id, askAgain,
          changedText: shares ? NOT_SHARED : undefined,
        });
      },
    });
  }

  /** Takes what is shown off the table. That takes it from nobody, which is easily misunderstood, so it is said. */
  stop(): void {
    const title = this.table.shown()?.title;
    if (!title || this.table.isStopping()) return;
    const moment = this.moment();
    this.table.stop(this.campaignId(), isStopped => {
      const message = this.message();
      // One that offers "Undo" says who has the page, and is what the GM may be after now.
      if (moment !== this.moment() || message?.stays || (isStopped && message?.undo)) return;
      const name = quoted(title);
      if (isStopped === null) this.message.set({ text: `No answer. It isn’t known whether ${name} is still on the table.` });
      else this.message.set({ text: isStopped ? `${name} is off the table. Everyone still has it.` : `Couldn’t take ${name} off the table.` });
    });
  }

  /** Runs a save from the editor that also says who sees parts of the page. Without an answer they are in doubt. */
  whileSaving<T>(pageId: string, save$: Observable<T>): Observable<T> {
    return defer(() => {
      const change = this.begin(pageId, null);
      return save$.pipe(
        tap({
          // Before anybody hears of it: with the answer it is known again who sees the page.
          next: () => this.end(change),
          error: (error: unknown) => {
            if (!isRefused(error)) this.doubt({ pageId, name: 'this page', settle: () => null });
          },
        }),
        finalize(() => this.end(change)),
      );
    });
  }

  /**
   * Says who got something to see with a save. A save never opens the page, so players who were given a part and
   * don't have its page get that now. Whoever could read the part before and has lost the page since does not.
   *
   * @param isDone the GM has left the editor with it, so that "Undo" can't take away what they write next
   */
  afterSave(page: GmJournalPage, { chosen, changes, isRepeat }: SavedAudiences, isDone: boolean): void {
    // The page as the server has it now, so nothing from before is in doubt any more.
    this.doubts.update(doubts => doubts.filter(({ pageId }) => pageId !== page.id));
    const ids = chosen.map(({ id }) => id);
    const moment = isDone ? this.moment() : {};
    const lacksPage = (userId: number) => !isFor(page.audience, userId);
    const closed = chosen.filter(({ givenTo }) => givenTo.some(lacksPage));
    if (closed.length === 0) {
      if (ids.length > 0) this.onChanged({ page, ids, changes }, moment, { isRepeat, chosen });
      return;
    }
    const closedIds = closed.map(({ id }) => id);
    const change = this.begin(page.id, closedIds);
    const opening = closed.flatMap(({ id, audience, givenTo }) => {
      const open = (to: JournalAudience, openPage: boolean) => this.setAudience(change, page, id, to, openPage);
      const named = audience.kind === 'SOME' ? audience.userIds : [];
      const withPage = named.filter(userId => !lacksPage(userId) || givenTo.includes(userId));
      // The page opens for all who are named with it, so the others are named afterwards.
      return withPage.length === named.length ? [open(audience, true)] : [open(onlyFor(withPage), true), open(audience, false)];
    });
    this.inTurn(change, opening, {
      done: opened => this.onChanged({ page, ids, changes: [...changes, ...opened] }, moment, { isRepeat, chosen }),
      failed: error => this.onFailed(error, {
        page, ids: closedIds, changedText: `The page is saved, but not shared: it has ${HAS_CHANGED}`,
        failedText: `The page is saved, but not who sees ${closed.length > 1 ? 'its parts' : nameOnPage(page, closedIds[0])}.`,
        hasArrived: now => closed.every(({ id, audience, givenTo }) => (
          isSameAudience(audienceOf(now, id), audience) && givenTo.every(userId => isFor(now.audience, userId)))),
      }),
    });
  }

  /** Says that everyone can read a new line now, with "Undo". The page on screen has the line. */
  onLineShared(page: GmJournalPage, lineId: string, changes: readonly JournalAudienceChange[]): void {
    this.onChanged({ page, ids: [lineId], changes }, this.moment());
  }

  /**
   * Says that only the GM sees the recap they have just saved, if that is so and nothing else is to be said.
   *
   * @param ids its parts, without what was hidden in it
   */
  tellOfRecap(page: GmJournalPage, ids: readonly string[]): void {
    if (!canOffer(page, ids) || this.message() || !this.isFree(page.id)) return;
    const name = nameOfRecap(page, ids);
    this.message.set({ text: `${atStart(name)} is GM only.`, offer: { page, ids, name, given: [] } });
  }

  /** As "Everyone" in its window. The page is the one that the message was about, so the server refuses if it is another one by now. */
  shareOffered(): void {
    const offer = this.message()?.offer;
    if (!offer || !this.isFree(offer.page.id)) return;
    const { page, ids, name, given } = offer;
    const change = this.begin(page.id, ids);
    // What was given before is given again: it can be hidden by now, and a page that has to open leaves its other parts to those who had it.
    this.inTurn(change, [...given, ...ids].map(id => this.setAudience(change, page, id, EVERYONE, true)), {
      done: changes => this.onChanged({ page, ids: [...given, ...ids], name, changes }, change.moment, { isRepeat: given.length > 0 }),
      failed: error => this.onFailed(error, {
        page, ids: [...given, ...ids], name, failedText: `Couldn’t share ${name}.`, changedText: NOT_SHARED, hasArrived: now => ids.every(id => hasAll(now, id, EVERYONE)), offer,
      }),
    });
  }

  undo(): void {
    const undo = this.message()?.undo;
    if (!undo || !this.isFree(undo.page.id)) return;
    const { page, ids, name, changes } = undo;
    this.message.set({ text: 'Undoing', stays: 'waiting' });
    const change = this.begin(page.id, null);
    this.inTurn(change, [...changes].reverse().map(done => this.journal.undoAudience(this.campaignId(), done)), {
      done: undone => this.onChanged({ page, ids, name, changes: undone }, change.moment, { isUndo: true }),
      failed: (error, undone) => {
        if (statusOf(error) === 409) {
          undone.forEach(done => this.showAudiences(done));
          this.store.reload();
          const what = undone.length > 0 ? 'Only a part of this was undone' : 'Not undone';
          this.message.set({ text: `${what}: this page was changed in the meantime.` });
          return;
        }
        const wanted = withAudiences(page, [...changes].reverse().flatMap(({ before }) => before));
        this.onFailed(error, {
          page, ids, name, failedText: 'Not undone.', hasArrived: now => changes.flatMap(({ before }) => before).every(({ id }) => (
            isSameAudience(audienceOf(now, id), audienceOf(wanted, id)))),
        });
      },
    });
  }

  /** The GM is about to write: "Undo" could show players a part that gets a secret now. */
  forgetUndo(): void {
    this.moment.set({});
    if (!this.message()?.stays) this.message.set(null);
  }

  /** The server has said that a page has other readers than the screen shows. */
  lookAgain(pageId: string): void {
    this.doubt({ pageId, name: 'this page', settle: () => null });
  }

  /** Asks the server who sees the pages that are in doubt. */
  check(): void {
    new Set(this.doubts().map(({ pageId }) => pageId)).forEach(pageId => {
      if (this.checking.has(pageId)) return;
      this.checking.add(pageId);
      this.saves.add(this.journal.getGmPage(this.campaignId(), pageId)).subscribe({
        next: now => {
          this.checking.delete(pageId);
          this.onChecked(now);
        },
        error: (error: unknown) => {
          this.checking.delete(pageId);
          if (!isGone(error)) {
            this.message.set({ text: `No answer. It isn’t known who sees ${this.nameInDoubt(pageId)} now.`, stays: 'notKnown' });
            this.live.checkSoon();
            return;
          }
          // The page is gone, and the view says so once the lists are here.
          this.doubts.update(doubts => doubts.filter(doubt => doubt.pageId !== pageId));
          this.message.set(null);
          this.store.reload();
        },
      });
    });
  }

  /** "Stop" is under the finger, so there is no "Undo". */
  private tellShown({ id, title }: GmJournalPage, moment: object): void {
    if (moment === this.moment()) this.message.set({ text: `${quoted(title)} is on the table. Everyone sees it now.`, onTable: id });
  }

  /** Everyone has the page, so only the table is in doubt. */
  private tellIfShown(page: GmJournalPage, check$: Observable<JournalTableNote | null>, moment: object): void {
    const name = quoted(page.title);
    check$.subscribe({
      next: shown => {
        if (shown?.pageId === page.id) this.tellShown(page, moment);
        else this.message.set({ text: `Couldn’t show ${name}.` });
      },
      error: () => this.message.set({ text: `No answer. It isn’t known whether ${name} is on the table.` }),
    });
  }

  private isInDoubt(pageId: string): boolean {
    return this.doubts().some(doubt => doubt.pageId === pageId);
  }

  private ticking(id: string): Underway | undefined {
    return this.underway().find(change => change.ticks() !== null && change.ids?.includes(id));
  }

  private begin(pageId: string, ids: readonly string[] | null): Underway {
    if (!this.message()?.stays) this.message.set(null);
    const change = new Underway(pageId, ids, this.moment());
    this.underway.update(changes => [...changes, change]);
    return change;
  }

  private end(change: Underway): void {
    this.underway.update(changes => changes.filter(other => other !== change));
  }

  /** Sends who is ticked now. The page opens with it if that gives a part to somebody, by the last answer. */
  private sendTicks(change: Underway, page: GmJournalPage, id: string): void {
    const audience = change.ticks() ?? GM_ONLY;
    const known = withAudiences(page, change.changes.flatMap(({ now }) => now));
    const isGiven = compareReaders(readersOf(known, id), audience, this.context().players).gained.kind !== 'GM';
    this.send(change, page, id, audience, isGiven && id !== page.id);
  }

  private send(change: Underway, page: GmJournalPage, id: string, audience: JournalAudience, openPage: boolean): void {
    this.saves.add(this.setAudience(change, page, id, audience, openPage)).subscribe({
      next: answer => {
        change.changes.push(answer);
        this.showAudiences(answer);
      },
      error: (error: unknown) => {
        this.end(change);
        const wish = change.ticks();
        const wasBefore = audienceOf(withAudiences(page, change.changes.flatMap(({ now }) => now)), id);
        this.onFailed(error, {
          page, ids: [id], failedText: `Couldn’t save who sees ${nameOnPage(page, id)}.`, changedText: NOT_SHARED, hasArrived: now => hasAll(now, id, audience),
          goOn: now => wish !== null && [audience, wasBefore].some(known => isSameAudience(known, audienceOf(now, id))) && this.takeAway(now, id, wish),
        });
      },
      complete: () => {
        const wish = change.ticks();
        if (wish && !isSameAudience(wish, audience)) {
          this.sendTicks(change, page, id);
          return;
        }
        this.end(change);
        this.onChanged({ page, ids: [id], changes: change.changes }, change.moment);
      },
    });
  }

  private setAudience(change: Underway, page: GmJournalPage, id: string, audience: JournalAudience, openPage: boolean): Observable<JournalAudienceChange> {
    return defer(() => this.journal.setAudience(this.campaignId(), { type: typeOn(page, id), id, audience, openPage, seen: this.seenBefore(change, page) }));
  }

  /** The page as the GM saw it when they began a change, with the new stamps after what they have done themselves until the next request goes out. */
  private seenBefore({ changes, movedPins }: Underway, page: GmJournalPage): SeenStamps {
    const seen = seenOn(changes.reduce(withChange, page));
    const withMoved = movedPins.reduce((stamps, { before, now }) => (now.stamp && stamps[now.id] === before.stamp ? { ...stamps, [now.id]: now.stamp } : stamps), seen);
    // Players would get these where the server has them, which the GM doesn't see.
    return { ...withMoved, ...Object.fromEntries([...this.unsavedPins()].map(id => [id, ''])) };
  }

  /** The screen shows a pin where the GM has put it before the server has it there, so what they choose meanwhile only knows its stamp from before. */
  onPinMoved(before: GmJournalPin, now: GmJournalPin): void {
    if (isSameAudience(before.audience, now.audience)) this.underway().forEach(({ movedPins }) => movedPins.push({ before, now }));
  }

  /**
   * After a tick without an answer the GM may have taken off somebody who has it by now.
   *
   * @returns whether there was anybody to take it from
   */
  private takeAway(now: GmJournalPage, id: string, wish: JournalAudience): boolean {
    const audience = audienceOf(now, id);
    if (audience.kind !== 'SOME') return false;
    const kept = onlyFor(audience.userIds.filter(userId => isFor(wish, userId)));
    if (isSameAudience(kept, audience)) return false;
    this.send(this.begin(now.id, [id]), now, id, kept, false);
    return true;
  }

  /** @param chosen for a save: the parts whose audience the GM chose with it */
  private onChanged(
    sharing: Sharing, moment: object, { isUndo = false, isRepeat = false, chosen }: { isUndo?: boolean; isRepeat?: boolean; chosen?: readonly ChosenAudience[] } = {},
  ): void {
    const { page, ids, name, changes } = sharing;
    const known = this.latest(page);
    const now = withAudiences(known, changes.flatMap(change => change.now));
    // What an earlier save without an answer did is not among the changes.
    const before = isRepeat
      ? withAudiences(known, ids.map((id): JournalAudienceState => ({ type: 'PART', id, audience: { kind: 'GM' } })))
      : withAudiences(known, [...changes].reverse().flatMap(change => change.before));
    changes.forEach(change => this.showAudiences(change));

    const told = describeSharing(before, now, ids, this.context(), name);
    // A save says by itself what it hid. And "Undo" twice in a row must not give back what was just taken.
    const isToldAnyway = chosen && !told?.isWider;
    const undoable = chosen ? withoutHidden(changes, chosen, before, now, this.context().players) : changes;
    const canUndo = undoable.length > 0 && moment === this.moment() && !isRepeat && (!isUndo || told?.isWider);
    this.message.set(told && !isToldAnyway ? { text: told.text, warnings: told.warnings, undo: canUndo ? { ...sharing, changes: undoable } : undefined } : null);
  }

  private onFailed(
    error: unknown,
    { page, ids, name = ids.length === 1 ? nameOnPage(page, ids[0]) : undefined, failedText, changedText, hasArrived, offer, goOn, askAgain }: {
      page: GmJournalPage; ids: readonly string[]; name?: string; failedText: string; hasArrived: (now: GmJournalPage) => boolean;
      /** If the server refused to give something because it isn't as the GM saw it. */
      changedText?: string;
      /** What was chosen in a message. What is left of it is offered again. */
      offer?: Offer;
      /** What is left to do. If it does something, that is told instead. */
      goOn?: (now: GmJournalPage) => boolean;
      /** For a change that the GM was asked about, if what they saw has changed. If it asks, nothing else is told. */
      askAgain?: (now: GmJournalPage) => boolean;
    },
  ): void {
    this.doubt({
      pageId: page.id,
      name: name ?? 'this page',
      settle: now => {
        const again = offer && leftOf(offer, now);
        const partOf = again?.given.length ? `Only a part of ${again.name} was shared` : null;
        if (changedText && isNotAsSeen(error) && !hasArrived(now)) {
          return askAgain?.(now) ? null : { text: partOf ? `${partOf}: the page has ${HAS_CHANGED}` : changedText, offer: again };
        }
        const text = partOf ? `${partOf}.` : failedText;
        if (!isRefused(error) && goOn?.(now)) return null;
        if (hasArrived(now)) {
          const told = describeSharing(page, now, ids, this.context(), name);
          return told && { text: told.text, warnings: told.warnings };
        }
        const isAsBefore = ids.every(id => isSameAudience(audienceOf(now, id), audienceOf(page, id)));
        // That it is offered again says it too.
        return { text: isRefused(error) && isAsBefore && !again ? `${failedText} Nothing has changed.` : text, offer: again };
      },
    });
  }

  private doubt(doubt: Doubt): void {
    this.doubts.update(doubts => [...doubts, doubt]);
    this.check();
  }

  private onChecked(now: GmJournalPage): void {
    const doubts = this.doubts().filter(({ pageId }) => pageId === now.id);
    if (doubts.length === 0) return;
    this.doubts.update(all => all.filter(doubt => !doubts.includes(doubt)));
    this.showAudiences({ now: statesOn(now), readers: now.readers });
    this.store.showLoaded(now);
    this.message.set(null);
    const message = doubts.map(({ settle }) => settle(now)).at(-1);
    if (message) this.message.set(message);
  }

  private nameInDoubt(pageId: string): string {
    const names = new Set(this.doubts().filter(doubt => doubt.pageId === pageId).map(({ name }) => name));
    return names.size === 1 ? [...names][0] : 'this page';
  }

  /**
   * One after the other. After a failure the rest is not sent. All of them are one turn in the queue, so what the GM saves
   * meanwhile comes after the last one. The queue only waits so long for the first answer, so each has a limit of its own.
   */
  private inTurn(
    change: Underway,
    requests: readonly Observable<JournalAudienceChange>[],
    { done, failed }: { done: (changes: JournalAudienceChange[]) => void; failed: (error: unknown, before: JournalAudienceChange[]) => void },
  ): void {
    this.saves.add(concat(...requests.map(request$ => request$.pipe(timeout({ first: ANSWER_TIMEOUT_MS }))))).subscribe({
      next: answer => change.changes.push(answer),
      complete: () => {
        this.end(change);
        done(change.changes);
      },
      error: (error: unknown) => {
        this.end(change);
        failed(error, change.changes);
      },
    });
  }

  private showAudiences(change: Pick<JournalAudienceChange, 'now' | 'readers'>): void {
    this.store.showAudiences(change);
    this.table.onAudiences(change.now);
  }

  /** The page as it is on screen, if it is still open. */
  private latest(page: GmJournalPage): GmJournalPage {
    const open = this.store.gmPage();
    return open?.id === page.id ? open : page;
  }
}

/**
 * The changes of a save as "Undo" takes them back: only what it gave. Its message doesn't say what it hid, so that stays hidden.
 *
 * @param changes that of the save itself first, then those that opened the page for whom it gave something
 */
export function withoutHidden(
  changes: readonly JournalAudienceChange[], chosen: readonly ChosenAudience[], before: GmJournalPage, now: GmJournalPage, players: readonly JournalPlayer[],
): JournalAudienceChange[] {
  // What the GM has set to "GM only" stays so, also for when the page is shared later.
  const isHidden = (id: string) => chosen.some(part => part.id === id && part.audience.kind === 'GM');
  // Nobody gets back what they have lost, though whoever got it instead loses it again.
  const isTaken = (id: string) => compareReaders(readersOf(before, id), readersOf(now, id), players).lost.kind !== 'GM';
  const wanted = (state: JournalAudienceState): JournalAudienceState => (
    isHidden(state.id) || isTaken(state.id) ? { ...state, audience: forBoth(readersOf(before, state.id), audienceOf(now, state.id)) } : state);
  return changes
    // Only the save itself takes something away. Each step after it goes back to exactly what was before it.
    .map((change, i) => (i === 0 ? { ...change, before: change.before.map(wanted) } : change))
    .filter(change => change.before.some(({ id, audience }) => !isSameAudience(audience, audienceIn(change.now, id, audience))));
}

/** What can still be shared of an offer after a try that failed. */
function leftOf(offer: Offer, now: GmJournalPage): Offer | undefined {
  const ids = offer.ids.filter(id => canOffer(now, [id]));
  const left = { ...offer, page: now, ids, given: [...offer.given, ...offer.ids.filter(id => !ids.includes(id))] };
  return isStillOpen(left, now) ? left : undefined;
}

/** Not once the GM has decided otherwise somewhere else, also about what was given before. */
function isStillOpen({ ids, given }: Offer, now: GmJournalPage): boolean {
  return canOffer(now, ids) && given.every(id => audienceOf(now, id).kind === 'ALL');
}

/** Whether a message can offer these to everyone: they are there, and only the GM sees them. */
function canOffer(page: GmJournalPage, ids: readonly string[]): boolean {
  return ids.length > 0 && ids.every(id => thingsOn(page).some(thing => thing.id === id) && readersOf(page, id).kind === 'GM');
}

/** Whether a thing is for exactly these, and players who are named have its page too. */
function hasAll(page: GmJournalPage, id: string, audience: JournalAudience): boolean {
  const hasPage = audience.kind !== 'SOME' || audience.userIds.every(userId => isFor(page.audience, userId));
  return hasPage && isSameAudience(audienceOf(page, id), audience);
}
