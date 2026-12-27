import { HttpErrorResponse } from '@angular/common/http';
import { WritableSignal, computed, signal } from '@angular/core';
import { Observable, defer, forkJoin, map, of, switchMap } from 'rxjs';

import { GmJournalPage, GmJournalSavedPage, JournalAudience } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { SaveQueue } from '../../../utils/save-queue';
import { JournalDraft, JournalDrafts } from '../journal-drafts.service';
import { toOrdinaryPage } from '../frame-builder/frame-answers';
import type { SavedAudiences } from '../journal-sharing';
import { READERS_OF_HIDDEN_PAGE, isReadersChanged } from '../readers-changed';
import { LineRange } from '../markdown/journal-textarea/markdown-edits';
import { hideLines } from './hide-lines';
import {
  PageForm, PartForm, afterSaving, asNewPage, chosenAudiences, contentsOf, formOf, hasContentsOf, isBlank, isSameForm, isSavedAs, mergeInto, newForm, newPartOn,
  saysWhoSees, toNewPage, withHidden,
} from './page-form';

/**
 * Why the last save didn't work. `changed`: the page was saved somewhere else in the meantime. `deleted`: it is
 * gone. `readers`: other players can see it than the screen showed. `noSheet`: its NPC or character can't be linked. `noPicture`: its picture is gone. `notDeleted`: it was to be deleted, and that failed.
 * `notEnded`: it is saved, but its session still runs.
 */
export type WritingProblem =
  | { readonly kind: 'noTitle' | 'changed' | 'deleted' | 'readers' | 'noSheet' | 'noPicture' | 'notEnded' }
  | { readonly kind: 'failed' | 'notDeleted'; readonly because: string | null };

interface SavedPage {
  readonly page: GmJournalPage;
  readonly audiences: SavedAudiences;
}

/** What the GM saw when they tapped "Save". */
interface SeenPage {
  /** Null if it wasn't loaded, or is new. */
  readonly page: GmJournalPage | null;
  readonly readers: string;
}

/** What the writing needs from outside. */
export interface WritingTools {
  readonly campaignId: number;
  readonly journal: JournalService;
  readonly drafts: JournalDrafts;
  readonly saves: SaveQueue;
  /** Around a save that says who sees parts of a page, so that nobody takes the old answer for true meanwhile. */
  readonly whileSharing: <T>(pageId: string, save$: Observable<T>) => Observable<T>;
  /** The page as the signs in the editor have it. Null if it isn't loaded. */
  readonly shownPage: (pageId: string) => GmJournalPage | null;
  /** Other players can see the page than was shown. It is to be loaded again. */
  readonly onReadersChanged: (written: WrittenPage, pageId: string) => void;
  readonly onSaved: (written: WrittenPage, saved: GmJournalPage, audiences: SavedAudiences) => void;
  /** The version from somewhere else, for a GM who wants to go on with that one. */
  readonly onOther: (written: WrittenPage, theirs: GmJournalPage) => void;
  readonly onDeleted: (written: WrittenPage) => void;
}

/**
 * One page while the GM writes it, from "Edit" or "New" until the server has it all.
 *
 * Every change goes to a draft on the device at once, and only a save, "Discard" or the GM's own choice removes
 * it. It outlives the editor: a save that is on its way when the GM goes elsewhere still ends here.
 *
 * A save without an answer may have worked. So the next one looks first whether its page is there. The old
 * contents never go out again: by now the GM may have hidden something in them.
 */
export class WrittenPage {
  private readonly current: WritableSignal<PageForm>;
  private readonly start: WritableSignal<PageForm>;
  private readonly id = signal<string | null>(null);
  private readonly lastProblem = signal<WritingProblem | null>(null);
  private readonly saving = signal(false);
  private readonly kept = signal(true);
  private readonly lastHiding = signal<{ readonly before: PageForm; readonly after: PageForm; readonly from: string; readonly to: string } | null>(null);

  /** Null for a page that the server doesn't have. */
  readonly pageId = this.id.asReadonly();
  readonly problem = this.lastProblem.asReadonly();
  readonly isSaving = this.saving.asReadonly();
  /** False when the device couldn't keep what was typed last. */
  readonly isKeptOnDevice = this.kept.asReadonly();
  readonly form = computed(() => this.current());
  readonly isChanged = computed(() => !isSameForm(this.current(), this.start()));
  /**
   * The part with the lines that were hidden last, until anything else changes or a save is sent. After that
   * the server may have hidden them, so that putting the old text back would not be enough.
   */
  readonly justHidden = computed(() => {
    const hiding = this.lastHiding();
    return hiding && hiding.after === this.current() ? hiding.to : null;
  });

  readonly draftKey: string;
  /** What was sent and not answered. */
  private readonly unanswered: WritableSignal<PageForm | null>;
  /** A save without an answer yet would change who sees the parts. */
  readonly isSharingOpen = computed(() => {
    const sent = this.unanswered();
    return sent !== null && saysWhoSees(sent);
  });
  private version: number;
  private readers: string;
  private wasKept = false;

  /** @param offered what the editor opens with, if that is not what the page has. Nobody has typed it, so leaving it loses nothing */
  private constructor(private readonly tools: WritingTools, draft: JournalDraft, private readonly offered: PageForm | null = null) {
    this.draftKey = tools.drafts.newKey(tools.campaignId);
    this.current = signal(draft.form);
    this.start = signal(draft.start);
    this.id.set(draft.pageId);
    this.version = draft.version;
    this.readers = draft.readers;
    this.unanswered = signal(draft.unanswered);
  }

  static ofNew(tools: WritingTools, form: PageForm): WrittenPage {
    return new WrittenPage(tools, { pageId: null, version: 0, readers: READERS_OF_HIDDEN_PAGE, start: form, form, unanswered: null });
  }

  static of(tools: WritingTools, page: GmJournalPage): WrittenPage {
    const form = formOf(page);
    return new WrittenPage(tools, { pageId: page.id, version: page.version, readers: page.readers, start: form, form, unanswered: null });
  }

  /** @param form the page with a recap to begin from */
  static ofRecap(tools: WritingTools, page: GmJournalPage, form: PageForm): WrittenPage {
    return new WrittenPage(tools, { pageId: page.id, version: page.version, readers: page.readers, start: formOf(page), form, unanswered: null }, form);
  }

  /** Goes on with what was written before. */
  static from(tools: WritingTools, draft: JournalDraft, draftKey: string): WrittenPage {
    const written = new WrittenPage(tools, draft);
    written.keep();
    tools.drafts.remove(draftKey);
    return written;
  }

  hasUnsaved(): boolean {
    return this.isChanged() || this.unanswered() !== null;
  }

  /** Whether anything would be lost without a save. */
  hasTyped(): boolean {
    return this.hasUnsaved() && this.current() !== this.offered;
  }

  change(values: Partial<PageForm>): void {
    if ('picture' in values && this.lastProblem()?.kind === 'noPicture') this.lastProblem.set(null);
    this.write({ ...this.current(), ...values });
  }

  changePart(key: string, values: Partial<Pick<PartForm, 'heading' | 'text'>>): void {
    this.writeParts(parts => parts.map(part => (part.key === key ? { ...part, ...values } : part)));
  }

  /**
   * What was chosen once is sent with every save until the server has it. Another choice can only replace it.
   *
   * @param givenTo a player who was ticked with it and couldn't read the part
   */
  chooseReaders(key: string, audience: JournalAudience, givenTo?: number): void {
    const named = audience.kind === 'SOME' ? audience.userIds : [];
    this.writeParts(parts => parts.map(part => (part.key === key ? {
      ...part, audience, givenTo: named.filter(id => id === givenTo || part.givenTo?.includes(id)), likePart: undefined, cutFrom: part.likePart ?? part.cutFrom,
    } : part)));
  }

  /**
   * @param page who the page is for
   * @returns the key of the new part
   */
  addPart(page: JournalAudience | null): string {
    const part = newPartOn(page);
    this.writeParts(parts => [...parts, part]);
    return part.key;
  }

  /** Past the next part that is still there. */
  movePart(key: string, by: -1 | 1): void {
    this.writeParts(parts => {
      const from = parts.findIndex(part => part.key === key);
      let to = from + by;
      while (parts[to]?.isDeleted) to += by;
      if (from < 0 || !parts[to]) return parts;
      const others = parts.filter(part => part.key !== key);
      return [...others.slice(0, to), parts[from], ...others.slice(to)];
    });
  }

  /** What was written in it can be taken back until the page is saved. An empty part just goes. */
  deletePart(key: string): void {
    this.writeParts(parts => parts
      .filter(part => part.key !== key || !isBlank(part))
      .map(part => (part.key === key ? { ...part, isDeleted: true } : part)));
  }

  restorePart(key: string): void {
    this.writeParts(parts => parts.map(part => (part.key === key ? { ...part, isDeleted: undefined } : part)));
  }

  /**
   * Cuts lines out of a part into one for the GM only.
   *
   * @returns the key of the part that has them now
   */
  hideLines(key: string, range: LineRange): string {
    const before = this.current();
    const { form, hiddenKey } = hideLines(before, key, range);
    this.write(form);
    this.lastHiding.set({ before, after: form, from: key, to: hiddenKey });
    return hiddenKey;
  }

  /** @returns the key of the part that has the lines back */
  undoHiding(): string | null {
    const hiding = this.lastHiding();
    if (!hiding || !this.justHidden()) return null;
    this.write(hiding.before);
    return hiding.from;
  }

  save(): void {
    if (this.saving()) return;
    if (!toOrdinaryPage(this.current()).title.trim()) {
      this.lastProblem.set({ kind: 'noTitle' });
      return;
    }
    this.lastProblem.set(null);
    this.saving.set(true);
    const pageId = this.id();
    // As the GM sees it with this tap.
    const seen = { page: pageId === null ? null : this.tools.shownPage(pageId), readers: this.readersSeen() };
    const save$ = this.tools.saves.add(defer(() => this.send(seen)));
    const isSharing = this.isSharingOpen() || saysWhoSees(this.current());
    (pageId !== null && isSharing ? this.tools.whileSharing(pageId, save$) : save$).subscribe({
      next: ({ page, audiences }) => {
        this.saving.set(false);
        this.readers = page.readers;
        this.tools.onSaved(this, page, audiences);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.onFailed(error);
      },
    });
  }

  /** Gives up what was written here for the version from somewhere else. */
  loadOther(): void {
    this.load(theirs => {
      this.discard();
      this.tools.onOther(this, theirs);
    });
  }

  /** Saves the GM's own changes over the version from somewhere else. */
  keepMine(): void {
    this.load(theirs => {
      const mine = this.current();
      const before = this.start();
      this.startFrom(theirs);
      this.write(mergeInto(this.start(), before, mine));
      this.save();
    });
  }

  saveAsNew(): void {
    this.id.set(null);
    this.version = 0;
    this.readers = READERS_OF_HIDDEN_PAGE;
    this.unanswered.set(null);
    this.start.set(newForm(this.current().kind));
    this.write(asNewPage(this.current()));
    this.save();
  }

  /** For a sheet that has left the campaign or has a page already. The page of a character becomes one of a person. */
  saveWithoutSheet(): void {
    const { kind } = this.current();
    this.change({ sheetId: undefined, kind: kind === 'CHARACTER' && this.id() === null ? 'PERSON' : kind });
    this.save();
  }

  saveWithoutPicture(): void {
    this.change({ picture: undefined });
    this.save();
  }

  /** Deletes the page itself, and with it what was not saved. */
  deletePage(): void {
    const pageId = this.id();
    if (pageId === null || this.saving()) return;
    this.lastProblem.set(null);
    this.saving.set(true);
    const isGone = () => {
      this.saving.set(false);
      this.discard();
      this.tools.onDeleted(this);
    };
    this.tools.saves.add(this.tools.journal.deletePage(this.tools.campaignId, pageId)).subscribe({
      next: isGone,
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 404) {
          isGone();
          return;
        }
        this.saving.set(false);
        this.lastProblem.set({ kind: 'notDeleted', because: reasonOf(error) });
      },
    });
  }

  /**
   * Ends the session whose page this is.
   *
   * @param answered also if it failed, which `problem` says then
   */
  endSession(answered: () => void): void {
    if (this.saving()) return;
    this.lastProblem.set(null);
    this.saving.set(true);
    const onAnswer = (problem: WritingProblem | null) => {
      this.saving.set(false);
      this.lastProblem.set(problem);
      answered();
    };
    this.tools.saves.add(this.tools.journal.stopSession(this.tools.campaignId)).subscribe({
      error: () => onAnswer({ kind: 'notEnded' }),
      complete: () => onAnswer(null),
    });
  }

  discard(): void {
    this.tools.drafts.remove(this.draftKey);
  }

  private write(form: PageForm): void {
    this.current.set(form);
    this.wasKept = false;
    this.keep();
  }

  private writeParts(change: (parts: readonly PartForm[]) => readonly PartForm[]): void {
    this.write({ ...this.current(), parts: change(this.current().parts) });
  }

  private send(seen: SeenPage): Observable<SavedPage> {
    const before = this.unanswered();
    if (!before) return this.sendNow(false, seen);
    return this.findArrived(before).pipe(switchMap(page => {
      if (!page) return this.sendNow(true, seen);
      const arrived = this.savedAs(before, page, true);
      return this.isChanged()
        ? this.sendNow(true, seen).pipe(map(({ page: latest, audiences }) => ({ page: latest, audiences: joinAudiences(arrived.audiences, audiences) })))
        : of(arrived);
    }));
  }

  /** @param isRepeat an earlier save wasn't answered */
  private sendNow(isRepeat: boolean, { page, readers }: SeenPage): Observable<SavedPage> {
    const { campaignId, journal } = this.tools;
    const sent = toOrdinaryPage(this.current());
    this.unanswered.set(sent);
    this.lastHiding.set(null);
    this.keep();
    const pageId = this.id();
    const answer$: Observable<GmJournalPage | GmJournalSavedPage> = pageId === null
      ? journal.createPage(campaignId, toNewPage(sent))
      : journal.updatePage(campaignId, pageId, { version: this.version, readers, ...contentsOf(withHidden(sent, page)) });
    return answer$.pipe(map(saved => this.savedAs(sent, saved, isRepeat)));
  }

  private savedAs(sent: PageForm, saved: GmJournalPage | GmJournalSavedPage, isRepeat: boolean): SavedPage {
    this.accept(sent, saved);
    return { page: saved, audiences: { chosen: chosenAudiences(sent, saved), changes: 'change' in saved ? [saved.change] : [], isRepeat } };
  }

  /** The page with the contents of a save that was not answered, if that did reach the server. */
  private findArrived(form: PageForm): Observable<GmJournalPage | undefined> {
    const { campaignId, journal } = this.tools;
    const pageId = this.id();
    if (pageId !== null) {
      return journal.getGmPage(campaignId, pageId).pipe(map(page => (page.version !== this.version && isSavedAs(form, page) ? page : undefined)));
    }
    return journal.getGmIndex(campaignId).pipe(
      map(index => index.pages.filter(({ kind, title }) => kind === form.kind && title === form.title.trim())),
      switchMap(pages => (pages.length > 0 ? forkJoin(pages.map(({ id }) => journal.getGmPage(campaignId, id))) : of([]))),
      map(pages => pages.find(page => hasContentsOf(form, page))),
    );
  }

  private accept(sent: PageForm, saved: GmJournalPage): void {
    this.unanswered.set(null);
    this.id.set(saved.id);
    this.version = saved.version;
    this.start.set(afterSaving(sent, sent, saved));
    this.current.set(afterSaving(toOrdinaryPage(this.current()), sent, saved));
    this.keep();
  }

  private onFailed(error: unknown): void {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    // Refused, so the server has not taken it. Without a login it wasn't even asked.
    if (status >= 400 && status < 500 && status !== 401) this.unanswered.set(null);
    this.keep();
    const pageId = this.id();
    if (pageId !== null && isReadersChanged(error)) {
      this.lastProblem.set({ kind: 'readers' });
      this.tools.onReadersChanged(this, pageId);
    } else if (status === 409) this.lastProblem.set({ kind: 'changed' });
    else if (status === 404 && pageId !== null) this.lastProblem.set({ kind: 'deleted' });
    else if (this.current().sheetId !== undefined && fieldErrorsOf(error)?.['sheetId']) this.lastProblem.set({ kind: 'noSheet' });
    else if (this.current().picture && fieldErrorsOf(error)?.['pictureId']) this.lastProblem.set({ kind: 'noPicture' });
    else this.lastProblem.set({ kind: 'failed', because: reasonOf(error) });
  }

  private load(onLoaded: (theirs: GmJournalPage) => void): void {
    const pageId = this.id();
    if (pageId === null || this.saving()) return;
    this.saving.set(true);
    this.tools.saves.add(this.tools.journal.getGmPage(this.tools.campaignId, pageId)).subscribe({
      next: theirs => {
        this.saving.set(false);
        onLoaded(theirs);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        // Nothing is decided yet, so the question stays, unless there is no other version any more.
        if (error instanceof HttpErrorResponse && error.status === 404) this.lastProblem.set({ kind: 'deleted' });
      },
    });
  }

  private startFrom(page: GmJournalPage): void {
    this.version = page.version;
    this.start.set(formOf(page));
  }

  /** Who reads the page, by what the signs say now, or said when they were last there. */
  private readersSeen(): string {
    const pageId = this.id();
    if (pageId !== null) this.readers = this.tools.shownPage(pageId)?.readers ?? this.readers;
    return this.readers;
  }

  private toDraft(): JournalDraft {
    return { pageId: this.id(), version: this.version, readers: this.readersSeen(), start: this.start(), form: this.current(), unanswered: this.unanswered() };
  }

  /** Brings the draft in step, unless somebody else goes on with it by now. Typing makes a new one. */
  private keep(): void {
    const { drafts } = this.tools;
    if (this.wasKept && !drafts.has(this.draftKey)) return;
    if (this.hasUnsaved()) {
      this.kept.set(drafts.write(this.draftKey, this.toDraft()));
      this.wasKept = true;
    } else {
      drafts.remove(this.draftKey);
    }
  }
}

function joinAudiences(first: SavedAudiences, then: SavedAudiences): SavedAudiences {
  const chosenAgain = new Set(then.chosen.map(({ id }) => id));
  return {
    chosen: [...first.chosen.filter(({ id }) => !chosenAgain.has(id)), ...then.chosen],
    changes: [...first.changes, ...then.changes],
    isRepeat: true,
  };
}

function fieldErrorsOf(error: unknown): Record<string, string> | undefined {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) return undefined;
  return (error.error as { fieldErrors?: Record<string, string> } | null)?.fieldErrors;
}

/** In words that follow "Couldn’t save this page: ". */
function reasonOf(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  if (error.status === 401) return 'you are signed out';
  if (error.status === 404) return 'this Journal isn’t open to you any more';
  if (error.status !== 400) return null;
  const fields = fieldErrorsOf(error);
  return fields ? Object.entries(fields).map(([field, message]) => message + partNamed(field)).join('. ') : 'the campaign has ended';
}

/** For "parts[2].text" " (part 3)". */
function partNamed(field: string): string {
  const position = /^parts\[(\d+)\]/.exec(field)?.[1];
  return position === undefined ? '' : ` (part ${Number(position) + 1})`;
}
