import { Signal, computed, effect, inject, linkedSignal, untracked } from '@angular/core';

import { GmJournalPage, JournalCharacter, JournalPageKind } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { ChangeKeeper, UnsavedChanges } from '../../services/unsaved-changes.service';
import { newFrame } from './frame-builder/frame-answers';
import { findPage, isGmIndex, runningSession, sectionOfKind } from './journal-contents';
import { JournalDrafts, StoredDraft } from './journal-drafts.service';
import { JournalPlace, JournalStep, isList } from './journal-place';
import { JournalSharing, SavedAudiences } from './journal-sharing';
import { JournalStore } from './journal-store.service';
import { PageStart } from './new-page/new-page';
import { newForm } from './page-editor/page-form';
import { WritingTools, WrittenPage } from './page-editor/written-page';
import { ChosenPicture } from './picture/picture-window/picture-window';
import { quoted } from './quoted';
import { recapForm, recapIds, withNewLines } from './session/recap';

/**
 * What the GM writes in one Journal view: opens the editor, and leads on when it closes. Going anywhere else
 * closes it too; what is not saved then stays as a draft. Make it in a field of the view.
 */
export class JournalWriting implements ChangeKeeper {
  private readonly store = inject(JournalStore);
  private readonly journal = inject(JournalService);
  private readonly drafts = inject(JournalDrafts);

  /** The page in the editor, or null while the GM reads. */
  readonly page = linkedSignal<JournalStep, WrittenPage | null>({ source: () => this.place.at(), computation: () => null });
  /** While a picture is chosen that becomes a page: how that began. Null again once the page or the editor is there. */
  readonly newPicture = linkedSignal<unknown, PageStart | null>({ source: () => [this.place.at(), this.page()], computation: () => null });
  /** Its page on the way to the server. */
  readonly adding = linkedSignal<PageStart | null, WrittenPage | null>({ source: this.newPicture, computation: () => null });
  /**
   * Written and not saved, without what is in the editor. Beside the list everything, because a click there
   * leaves the editor. On a phone everything on the start, and on a page what belongs to it.
   */
  readonly unsaved = computed<readonly StoredDraft[]>(() => {
    const at = this.place.at();
    if (!this.mayWrite()) return [];
    return this.drafts.of(this.campaignId())
      .filter(({ key }) => key !== this.page()?.draftKey && key !== this.adding()?.draftKey)
      .filter(draft => this.isWide() || isList(at) || isAbout(at, draft));
  });

  /** What is in the editor belongs to the session that runs, so that a save ends it. */
  readonly endsSession = computed(() => {
    const pageId = this.page()?.pageId();
    return pageId != null && this.isRunning(pageId);
  });

  /** The parts of the recap, if that is what was saved last: its session may not have ended with it. */
  private recap: readonly string[] = [];

  constructor(
    private readonly campaignId: Signal<number>,
    private readonly mayWrite: Signal<boolean>,
    private readonly isWide: Signal<boolean>,
    private readonly place: JournalPlace,
    private readonly sharing: JournalSharing,
  ) {
    inject(UnsavedChanges).watch(this);
    effect(() => {
      const page = this.adding();
      // Only then is there something to do in the editor.
      if (page?.problem()) untracked(() => this.open(page));
    });
  }

  writeNew(kind: JournalPageKind, title = ''): void {
    this.markScroll();
    this.open(WrittenPage.ofNew(this.tools(), kind === 'FRAME' ? newFrame(title) : { ...newForm(kind), title }));
  }

  choosePicture(start: PageStart): void {
    this.markScroll();
    this.newPicture.set(start);
  }

  /** A page that is its picture is complete with that, so it is saved at once. */
  addPicture({ picture, name }: ChosenPicture): void {
    const page = WrittenPage.ofNew(this.tools(), newForm(this.newPicture()?.kind ?? 'PICTURE'));
    page.change({ title: name, picture });
    this.adding.set(page);
    page.save();
  }

  /**
   * Goes on with what was written on the page before, if it was not saved. A draft that began from an older
   * version would bring that back, so it only opens when the GM asks for it with "Continue".
   */
  edit(page: GmJournalPage): void {
    this.goOnOrBegin(({ pageId, version }) => pageId === page.id && version === page.version, () => WrittenPage.of(this.tools(), page));
  }

  /** The first page of a character. */
  writeAbout({ sheetId, name }: JournalCharacter): void {
    this.goOnOrBegin(draft => isPageOf(sheetId, draft), () => WrittenPage.ofNew(this.tools(), newForm('CHARACTER', { title: name, sheetId })));
  }

  goOn(draft: StoredDraft): void {
    const at = this.place.at();
    const index = this.store.index();
    const { pageId } = draft;
    const isElsewhere = pageId !== null && index !== null && findPage(index, pageId) !== undefined
      && !(at.kind === 'page' && at.pageId === pageId);
    if (isElsewhere) this.place.go({ kind: 'page', pageId });
    else this.markScroll();
    this.open(WrittenPage.from(this.tools(), draft, draft.key));
  }

  discard(draft: StoredDraft): void {
    this.drafts.remove(draft.key);
  }

  /** The page of a session that has no recap yet. Saving it ends the session, if that still runs. */
  writeRecap(page: GmJournalPage): void {
    const index = this.store.index();
    if (!isGmIndex(index)) return;
    // Tonight can stand beside the list by itself, but only while it runs.
    if (this.place.at().kind !== 'page') this.place.go({ kind: 'page', pageId: page.id });
    this.goOnOrBegin(
      ({ pageId, version }) => pageId === page.id && version === page.version,
      () => WrittenPage.ofRecap(this.tools(), page, recapForm(page, index, this.recap)),
      draft => ({ ...draft, form: withNewLines(draft.form, page, index) }),
    );
  }

  save(): void {
    const page = this.page();
    if (!page?.pageId() || page.hasUnsaved()) {
      page?.save();
      return;
    }
    if (this.endsSession()) {
      this.endSession(page, () => {
        this.closeIfDone(page);
        this.tellOfRecap(page);
      });
      return;
    }
    // It can have ended already, with a request that had no answer. Then there is nothing left to do.
    this.close();
    this.tellOfRecap(page);
  }

  /** Without what is not saved, which stays as a draft. */
  close(): void {
    this.page.set(null);
  }

  isSaving(): boolean {
    return this.sharing.saves.isBusy();
  }

  /** Normally empty: drafts are there when the GM signs in again. */
  unsavedText(): string {
    return this.drafts.unkeptTitles().map(title => `the Journal page ${quoted(title)}`).join(', ');
  }

  private goOnOrBegin(isIts: (draft: StoredDraft) => boolean, begin: () => WrittenPage, bringUpToDate = (draft: StoredDraft) => draft): void {
    const draft = this.drafts.of(this.campaignId()).filter(isIts).at(-1);
    if (draft) {
      this.goOn(bringUpToDate(draft));
      return;
    }
    this.markScroll();
    this.open(begin());
  }

  /** "Undo" goes first: it could show players a part that the GM is about to write a secret into. */
  private open(written: WrittenPage): void {
    this.sharing.forgetUndo();
    this.page.set(written);
  }

  /** Only when leaving what is read: from an editor there is nothing to come back to. */
  private markScroll(): void {
    if (!this.page()) this.place.markScroll();
  }

  private tools(): WritingTools {
    return {
      campaignId: untracked(this.campaignId),
      journal: this.journal,
      drafts: this.drafts,
      saves: this.sharing.saves,
      whileSharing: (pageId, save$) => this.sharing.whileSaving(pageId, save$),
      shownPage: pageId => {
        const page = this.store.gmPage();
        return page?.id === pageId ? page : null;
      },
      onReadersChanged: (written, pageId) => {
        // A new page that had arrived after all is not open yet.
        if (this.page() === written) this.showPageOf(written, pageId);
        this.sharing.lookAgain(pageId);
      },
      onSaved: (written, saved, audiences) => this.onSaved(written, saved, audiences),
      onDeleted: written => this.onDeleted(written),
      onOther: (written, theirs) => {
        // The GM may have gone elsewhere while it was loaded.
        if (this.page() === written) this.page.set(WrittenPage.of(this.tools(), theirs));
      },
    };
  }

  private onSaved(written: WrittenPage, saved: GmJournalPage, audiences: SavedAudiences): void {
    const isRunning = this.isRunning(saved.id);
    this.recap = recapIds(written.form());
    this.store.showSaved(saved, this.isOpen(written));
    if (isRunning) this.endSession(written, () => this.onDone(written, saved, audiences));
    else this.onDone(written, saved, audiences);
  }

  private onDone(written: WrittenPage, saved: GmJournalPage, audiences: SavedAudiences): void {
    if (this.isOpen(written)) this.showPageOf(written, saved.id);
    this.closeIfDone(written);
    this.sharing.afterSave(saved, audiences, this.page() === null);
    this.tellOfRecap(written);
  }

  /** After a save. The GM goes on writing if they have typed meanwhile, or if the session could not be ended. */
  private closeIfDone(written: WrittenPage): void {
    if (this.isOpen(written)) this.page.set(written.isChanged() || written.problem() ? written : null);
  }

  /** Who has the recap now, with the way to give it to everyone. Not while the GM still writes or has not saved all of it, or if they are elsewhere. */
  private tellOfRecap(written: WrittenPage): void {
    const page = this.store.gmPage();
    if (page && page.id === written.pageId() && this.page() === null && !written.isChanged()) this.sharing.tellOfRecap(page, recapIds(written.form()));
  }

  /** In the editor, or a picture on its way to becoming a page. */
  private isOpen(written: WrittenPage): boolean {
    return this.page() === written || this.adding() === written;
  }

  private endSession(written: WrittenPage, answered: () => void): void {
    written.endSession(() => {
      if (!written.problem()) {
        this.store.showEnded(written.pageId()!);
        this.sharing.table.onSessionEnded();
        if (this.page() === written) {
          // The lines that the GM looked at are folded away, and the recap begins at the top. The editor stays open.
          this.place.markScroll(0);
          this.page.set(written);
        }
      }
      answered();
    });
  }

  private isRunning(pageId: string): boolean {
    const [index, open] = [this.store.index(), this.store.page()];
    // Right after the start the lists don't know of it yet.
    return open?.id === pageId ? open.session?.running === true : index !== null && runningSession(index)?.id === pageId;
  }

  /** The place of a page that was new a moment ago. The editor stays open. */
  private showPageOf(written: WrittenPage, pageId: string): void {
    const at = this.place.at();
    if (at.kind === 'page' && at.pageId === pageId) return;
    this.place.goToNew(pageId, sectionOfKind(written.form().kind));
    this.page.set(written);
  }

  private onDeleted(written: WrittenPage): void {
    if (this.page() === written) this.place.back();
    this.store.reload();
  }
}

/** Whether it belongs to the page or the character that is open. */
function isAbout(at: JournalStep, draft: StoredDraft): boolean {
  if (at.kind === 'page') return draft.pageId === at.pageId;
  return at.kind === 'character' && isPageOf(at.sheetId, draft);
}

/** A character has at most one page, so another draft without a page is not about them. */
function isPageOf(sheetId: number, { pageId, form }: StoredDraft): boolean {
  return pageId === null && form.kind === 'CHARACTER' && form.sheetId === sheetId;
}
