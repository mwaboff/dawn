import { ElementRef, Signal, computed, effect, inject, signal, untracked } from '@angular/core';

import { GmJournalIndex, GmJournalPage } from '../../../models/journal-api.model';
import { keyboardOver } from '../../../utils/keyboard-height.utils';
import { describeDay, runningSession } from '../journal-contents';
import { JournalPlace } from '../journal-place';
import { JournalSharing } from '../journal-sharing';
import { JournalWriting } from '../journal-writing';
import { isForgotten } from './session-days';
import { WaitingLine } from './line-drafts.service';
import { SessionStart } from './session-start';
import { SessionWriting } from './session-writing';

/** What a session needs to know of the Journal view that it is in. */
export interface SessionView {
  readonly campaignId: Signal<number>;
  readonly mayWrite: Signal<boolean>;
  readonly index: Signal<GmJournalIndex | null>;
  /** The page that the GM looks at, once it is loaded. */
  readonly page: Signal<GmJournalPage | null>;
  readonly isWide: Signal<boolean>;
  readonly place: JournalPlace;
  readonly sharing: JournalSharing;
  readonly writing: JournalWriting;
}

/** All that a GM does with sessions, from the start over the lines of the evening to the recap. Make it in a field of the view. */
export class JournalSession {
  private readonly keyboard = keyboardOver(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  readonly mayWrite: Signal<boolean>;
  readonly isWide: Signal<boolean>;

  /** The page of the running session while it is on screen to be written on. */
  readonly tonight = computed(() => {
    const page = this.view.page();
    return this.view.mayWrite() && page?.session?.running ? page : null;
  });
  readonly lines: SessionWriting;
  readonly start: SessionStart;

  /** The number of the one that can be started now. One that somebody forgot to end doesn't stand in the way. */
  readonly nextNumber = computed(() => {
    const index = this.view.index();
    const running = index && runningSession(index)?.session;
    return index && this.view.mayWrite() && (!running || isForgotten(running)) ? index.nextSessionNumber : null;
  });
  readonly forgotten = computed(() => {
    const session = this.tonight()?.session;
    return session && isForgotten(session) ? `Session ${session.number} has been running since ${describeDay(session.date!)}.` : null;
  });

  /** One field at a time: a line that is being changed has its own. */
  readonly hasField = computed(() => {
    const tonight = this.tonight();
    return tonight !== null && this.lines.edited()?.pageId !== tonight.id;
  });
  /** How much of the view a phone's keyboard covers, while something is written into the page itself. */
  readonly keyboardLift = computed(() => (this.view.page()?.session ? this.keyboard() : 0));

  /** A session can be written up later, too, from its lines. */
  private readonly lacksRecap = computed(() => {
    const page = this.view.page();
    return page?.session !== undefined && page.parts.length === 0;
  });
  /** What "Edit" does on this page. A session ends with its recap. */
  readonly editLabel = computed(() => {
    if (this.tonight()) return 'End session';
    return this.lacksRecap() ? 'Write the recap' : 'Edit';
  });

  /** The line to be opened as soon as its page is there. */
  private readonly toCheck = signal<{ readonly line: WaitingLine; readonly pageId: string } | null>(null);

  constructor(private readonly view: SessionView) {
    const { campaignId, mayWrite, index, isWide, place, sharing } = view;
    this.mayWrite = mayWrite;
    this.isWide = isWide;
    this.lines = new SessionWriting(campaignId, mayWrite, index, this.tonight, sharing);
    this.start = new SessionStart(campaignId, index, place, sharing.saves);
    effect(() => this.openChecked());
  }

  /** "Edit", or for a session without a recap what it is made from. */
  edit(page: GmJournalPage): void {
    const { writing } = this.view;
    if (this.tonight()) this.lines.finish(latest => writing.writeRecap(latest));
    else if (this.lacksRecap()) writing.writeRecap(page);
    else writing.edit(page);
  }

  /** Opens a line that was refused, where the reason stands beside who sees it now. It may be of an earlier session. */
  check(line: WaitingLine): void {
    const pageId = line.lineId ? line.pageId : this.tonight()?.id ?? line.pageId;
    if (this.view.page()?.id !== pageId) this.view.place.go({ kind: 'page', pageId });
    this.toCheck.set({ line, pageId });
  }

  /** Not before the page is there: only then it is known who sees the line now. */
  private openChecked(): void {
    const [asked, at, page] = [this.toCheck(), this.view.place.at(), this.view.page()];
    if (!asked) return;
    const { line, pageId } = asked;
    const isThere = page?.id === pageId;
    const isOnItsWay = !isThere && at.kind === 'page' && at.pageId === pageId;
    if (isOnItsWay) return;
    this.toCheck.set(null);
    // Tonight can stand beside the list by itself, wherever the GM is.
    if (isThere) untracked(() => this.lines.startEditing({ key: line.key, text: line.text, stored: null, waiting: line }, pageId));
  }

  /** Lines that still wait go first: once the session has ended it takes no more. */
  save(): void {
    this.lines.send();
    this.view.writing.save();
  }
}
