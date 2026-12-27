import { HttpErrorResponse } from '@angular/common/http';
import { WritableSignal, computed, signal } from '@angular/core';
import { Observable, defer, forkJoin, map, of, switchMap } from 'rxjs';

import { GmJournalPage, GmJournalSavedPage } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { SaveQueue } from '../../../utils/save-queue';
import { JournalDraft, JournalDrafts } from '../journal-drafts.service';
import type { SavedAudiences } from '../journal-sharing';
import { LineRange } from '../markdown/journal-textarea/markdown-edits';
import { hideLines } from './hide-lines';
import {
  PageForm, PartForm, afterSaving, asNewPage, chosenAudiences, contentsOf, formOf, hasTextsOf, isBlank, isSameForm, mergeInto, newForm, newPart, toNewPage,
} from './page-form';

/**
 * Why the last save didn't work. `changed`: the page was saved somewhere else in the meantime. `deleted`: it is
 * gone. `noSheet`: its NPC or character can't be linked. `notDeleted`: it was to be deleted, and that failed.
 */
export type WritingProblem =
  | { readonly kind: 'noTitle' | 'changed' | 'deleted' | 'noSheet' }
  | { readonly kind: 'failed' | 'notDeleted'; readonly because: string | null };

/** What the writing needs from outside. */
export interface WritingTools {
  readonly campaignId: number;
  readonly journal: JournalService;
  readonly drafts: JournalDrafts;
  readonly saves: SaveQueue;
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
 * A save without an answer may have worked. So the same contents go out again before anything newer: the server
 * accepts what it already has, whatever the version, and a refusal then means that somebody else was there. A
 * new page is looked for in the Journal first, or it would be made twice.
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
  private version: number;
  private unanswered: PageForm | null;
  private wasKept = false;

  private constructor(private readonly tools: WritingTools, draft: JournalDraft) {
    this.draftKey = tools.drafts.newKey(tools.campaignId);
    this.current = signal(draft.form);
    this.start = signal(draft.start);
    this.id.set(draft.pageId);
    this.version = draft.version;
    this.unanswered = draft.unanswered;
  }

  static ofNew(tools: WritingTools, form: PageForm): WrittenPage {
    return new WrittenPage(tools, { pageId: null, version: 0, start: form, form, unanswered: null });
  }

  static of(tools: WritingTools, page: GmJournalPage): WrittenPage {
    const form = formOf(page);
    return new WrittenPage(tools, { pageId: page.id, version: page.version, start: form, form, unanswered: null });
  }

  /** Goes on with what was written before. */
  static from(tools: WritingTools, draft: JournalDraft, draftKey: string): WrittenPage {
    const written = new WrittenPage(tools, draft);
    written.keep();
    tools.drafts.remove(draftKey);
    return written;
  }

  hasUnsaved(): boolean {
    return this.isChanged() || this.unanswered !== null;
  }

  change(values: Partial<Omit<PageForm, 'parts'>>): void {
    this.write({ ...this.current(), ...values });
  }

  changePart(key: string, values: Partial<Pick<PartForm, 'heading' | 'text' | 'audience' | 'likePart'>>): void {
    this.writeParts(parts => parts.map(part => (part.key === key ? { ...part, ...values } : part)));
  }

  /** @returns the key of the new part */
  addPart(): string {
    const part = newPart();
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
    if (!this.current().title.trim()) {
      this.lastProblem.set({ kind: 'noTitle' });
      return;
    }
    this.lastProblem.set(null);
    this.saving.set(true);
    this.tools.saves.add(defer(() => this.send())).subscribe({
      next: ({ page, audiences }) => {
        this.saving.set(false);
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
    this.unanswered = null;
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

  private send(): Observable<{ page: GmJournalPage; audiences: SavedAudiences }> {
    const isRepeat = this.unanswered !== null;
    const sent = this.unanswered ?? this.current();
    this.unanswered = sent;
    this.lastHiding.set(null);
    this.keep();
    return this.request(sent, isRepeat).pipe(switchMap(saved => {
      this.accept(sent, saved);
      const audiences: SavedAudiences = { chosen: chosenAudiences(sent, saved), changes: 'change' in saved ? [saved.change] : [], isRepeat };
      return isRepeat && this.isChanged()
        ? this.send().pipe(map(({ page, audiences: later }) => ({ page, audiences: joinAudiences(audiences, later) })))
        : of({ page: saved, audiences });
    }));
  }

  private request(form: PageForm, isRepeat: boolean): Observable<GmJournalPage | GmJournalSavedPage> {
    const { campaignId, journal } = this.tools;
    const pageId = this.id();
    if (pageId !== null) return journal.updatePage(campaignId, pageId, { version: this.version, ...contentsOf(form) });
    const create$ = defer(() => journal.createPage(campaignId, toNewPage(form)));
    return isRepeat ? this.findArrived(form).pipe(switchMap(page => (page ? of(page) : create$))) : create$;
  }

  /** The new page, if the save that was not answered did reach the server. */
  private findArrived(form: PageForm): Observable<GmJournalPage | undefined> {
    const { campaignId, journal } = this.tools;
    return journal.getGmIndex(campaignId).pipe(
      map(index => index.pages.filter(({ kind, title }) => kind === form.kind && title === form.title.trim())),
      switchMap(pages => (pages.length > 0 ? forkJoin(pages.map(({ id }) => journal.getGmPage(campaignId, id))) : of([]))),
      map(pages => pages.find(page => hasTextsOf(form, page))),
    );
  }

  private accept(sent: PageForm, saved: GmJournalPage): void {
    this.unanswered = null;
    this.id.set(saved.id);
    this.version = saved.version;
    this.start.set(afterSaving(sent, sent, saved));
    this.current.set(afterSaving(this.current(), sent, saved));
    this.keep();
  }

  private onFailed(error: unknown): void {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    // Refused, so the server has not taken it. Without a login it wasn't even asked.
    if (status >= 400 && status < 500 && status !== 401) this.unanswered = null;
    this.keep();
    if (status === 409) this.lastProblem.set({ kind: 'changed' });
    else if (status === 404 && this.id() !== null) this.lastProblem.set({ kind: 'deleted' });
    else if (this.current().sheetId !== undefined && fieldErrorsOf(error)?.['sheetId']) this.lastProblem.set({ kind: 'noSheet' });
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

  private toDraft(): JournalDraft {
    return { pageId: this.id(), version: this.version, start: this.start(), form: this.current(), unanswered: this.unanswered };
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
