import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output,
  signal, viewChild, viewChildren,
} from '@angular/core';

import { GmJournalIndex, GmJournalPage, JournalAudience, JournalNpc } from '../../../models/journal-api.model';
import { ignoreHeldEnter } from '../../../utils/double-click.utils';
import { ConfirmDialog } from '../../confirm-dialog/confirm-dialog';
import { SaveProblem } from '../../save-problem/save-problem';
import { GM_ONLY } from '../audience/audience-changes';
import { audienceWords } from '../audience/audience-words';
import { readFirst } from '../audience/read-first';
import { PartSign, Unsure, partReaders, partSign, signOnceSaved, signUnless } from '../audience/part-readers';
import { headingOfNew, isOnlyPicture, npcsWithoutPage } from '../journal-contents';
import { JournalTextEditing } from '../markdown/journal-textarea/journal-text-editing';
import { JournalTextareaBar } from '../markdown/journal-textarea/journal-textarea-bar';
import { bringIntoSight } from '../markdown/journal-textarea/keep-in-sight';
import { LineRange } from '../markdown/journal-textarea/markdown-edits';
import { InsertPicture } from '../picture/insert-picture';
import { PageView } from '../page-view/page-view';
import { NpcChoice } from './npc-choice/npc-choice';
import { PageDetails } from './page-details/page-details';
import { PartForm, previewOf, storedAudience } from './page-form';
import { PartEditor } from './part-editor/part-editor';
import { WrittenPage } from './written-page';

/** The whole of one page to write. It fills its box, and only the page itself scrolls. */
@Component({
  selector: 'app-journal-page-editor',
  imports: [ConfirmDialog, InsertPicture, JournalTextareaBar, NpcChoice, PageDetails, PageView, PartEditor, SaveProblem],
  templateUrl: './page-editor.html',
  styleUrls: ['./page-editor.css', '../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [JournalTextEditing],
})
export class PageEditor {
  private readonly injector = inject(Injector);
  private readonly changes = inject(ChangeDetectorRef);

  readonly campaignId = input.required<number>();
  readonly written = input.required<WrittenPage>();
  readonly index = input.required<GmJournalIndex>();
  /** The page as the server has it now, for who sees what. Null while it isn't loaded. */
  readonly stored = input.required<GmJournalPage | null>();
  /** Why the stored page may not be right about who sees it. */
  readonly unsure = input<Unsure | null>(null);
  readonly isWide = input.required<boolean>();
  /** It is the page of the running session, which ends with the save. */
  readonly endsSession = input(false);
  readonly saved = output<void>();
  /** The GM is done here, and what was not saved is discarded. */
  readonly closed = output<void>();

  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly title = viewChild<ElementRef<HTMLInputElement>>('title');
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly bar = viewChild(JournalTextareaBar, { read: ElementRef<HTMLElement> });
  private leftAt = 0;
  readonly ignoreHeldEnter = ignoreHeldEnter;
  readonly headingOfNew = headingOfNew;
  private readonly partEditors = viewChildren(PartEditor);
  /** What would discard the changes, while the GM is asked about it. */
  readonly asking = signal<'close' | 'loadOther' | null>(null);
  readonly isPreview = signal(false);

  readonly form = computed(() => this.written().form());
  readonly isNew = computed(() => this.written().pageId() === null);
  /** It has no text, only its title and the picture. */
  readonly isPicture = computed(() => isOnlyPicture(this.form().kind));
  readonly parts = computed(() => (this.isPicture() ? [] : this.form().parts));
  readonly isCharacter = computed(() => this.form().kind === 'CHARACTER' && this.form().sheetId !== undefined);
  readonly lacksTitle = computed(() => this.written().problem()?.kind === 'noTitle' && !this.form().title.trim());
  readonly linkablePages = computed(() => this.index().pages.filter(({ id }) => id !== this.written().pageId()));
  readonly pageAudience = computed<JournalAudience | null>(() => {
    const id = this.written().pageId();
    if (id === null) return GM_ONLY;
    return (this.stored() ?? this.index().pages.find(page => page.id === id))?.audience ?? null;
  });

  /** The page as it would read and who would see its parts if it were saved now. Null while the text is on screen. */
  readonly preview = computed(() => (this.isPreview() && this.isWide() ? previewOf(this.form(), this.stored(), part => this.plannedSignOf(part)) : null));
  /** Only as long as a new person has no name. */
  readonly npcChoices = computed(() => {
    const { kind, title } = this.form();
    const npcs = this.isNew() && kind === 'PERSON' && !title.trim() ? npcsWithoutPage(this.index()) : [];
    return npcs.length > 0 ? npcs : null;
  });

  readonly problemText = computed(() => {
    const problem = this.written().problem();
    switch (problem?.kind) {
      case 'failed': return `Couldn’t save this page${problem.because ? `: ${problem.because}` : ''}. Your text is still here.`;
      case 'notDeleted': return `Couldn’t delete this page${problem.because ? `: ${problem.because}` : ''}.`;
      case 'noSheet': return 'The sheet can’t be linked to this page any more. Your text is still here.';
      case 'noPicture': return this.isPicture()
        ? 'This picture isn’t on the server any more. Choose another.'
        : 'The picture isn’t on the server any more. Your text is still here.';
      case 'changed': return 'This page was changed on another device.';
      case 'notEnded': return 'Couldn’t end the session.';
      case 'readers': return 'Not saved: who can see this page has changed. Check it, then save again.';
      case 'deleted': return 'This page was deleted on another device. Your text is still here.';
      default: return null;
    }
  });

  /** For every button that saves. */
  readonly hasToRead = readFirst(() => (this.written().problem()?.kind === 'readers' ? this.problemText() : null));

  constructor() {
    // Reading a page doesn't need the phone's keyboard, naming a new one does.
    afterNextRender(() => (this.isNew() && !this.form().title ? this.title() ?? this.heading() : this.heading()).nativeElement.focus({ preventScroll: true }));
    effect(() => {
      if (this.written().problem()?.kind !== 'noTitle') return;
      this.isPreview.set(false);
      this.title()?.nativeElement.focus();
    });
  }

  /**
   * Who sees a part now, in the server's last words. What was chosen here is not in it: the note below says
   * that, until it is saved. Null while the part isn't loaded.
   */
  signOf(part: PartForm): PartSign | null {
    const [page, stored, { players }] = [this.pageAudience(), this.storedAudienceOf(part), this.index()];
    if (!page || !stored) return null;
    const unsure = this.written().isSharingOpen() ? (this.written().isSaving() ? 'saving' : 'notKnown') : this.unsure();
    if (part.id) return signUnless(unsure, partSign(page, stored, players));
    // The server doesn't have the part, but its lines can still stand in the one they were cut from.
    const source = this.stored()?.parts.find(({ id }) => id === (part.likePart ?? part.cutFrom));
    const readers = source ? partReaders(page, source.audience) : GM_ONLY;
    return signUnless(unsure, { readers, words: audienceWords(readers, players), isOwn: false });
  }

  storedAudienceOf(part: PartForm): JournalAudience | null {
    return storedAudience(part, this.pageAudience(), this.stored());
  }

  /** The sign that a part will have once the page is saved. */
  private plannedSignOf(part: PartForm): PartSign | null {
    const [page, sign] = [this.pageAudience(), this.signOf(part)];
    const planned = part.audience ?? (sign?.unsure ? null : this.storedAudienceOf(part));
    // What follows the page is as unsure as that is.
    if (!page || !sign || !planned || (sign.unsure && planned.kind === 'ALL')) return sign;
    return signOnceSaved(page, planned, part.givenTo, this.index().players);
  }

  hasPartBeside(at: number, by: -1 | 1): boolean {
    const { parts } = this.form();
    return (by < 0 ? parts.slice(0, at) : parts.slice(at + 1)).some(part => !part.isDeleted);
  }

  addPart(): void {
    const key = this.written().addPart(this.pageAudience());
    // Now, not after the next round: a phone only opens its keyboard for a focus made during the tap.
    this.changes.detectChanges();
    this.editorOf(key)?.focusText();
  }

  movePart(key: string, by: -1 | 1): void {
    this.written().movePart(key, by);
    this.focusAfterwards(key);
  }

  deletePart(key: string): void {
    this.written().deletePart(key);
    this.focusAfterwards(key);
  }

  restorePart(key: string): void {
    this.written().restorePart(key);
    this.focusAfterwards(key);
  }

  /** Also in a part that is for the GM only: the lines stay hidden when that is shared. */
  hideLines(part: PartForm, range: LineRange): void {
    // Now, not in the next round: whoever types on right away does so in the text that is left. A box only takes a text
    // that differs from the one of the last round, so that has to be the one before the cut.
    this.changes.detectChanges();
    const hiddenKey = this.written().hideLines(part.key, range);
    this.changes.detectChanges();
    // The lines are gone from where the GM looks, so what says so must be in sight, above the keyboard too.
    afterNextRender(() => {
      const [scroller, message] = [this.scroller()?.nativeElement, this.editorOf(hiddenKey)?.hiddenNote()?.nativeElement];
      const stuck = this.isWide() ? this.bar()?.nativeElement.offsetHeight : 0;
      if (scroller && message) bringIntoSight(scroller, message.getBoundingClientRect(), stuck);
    }, { injector: this.injector });
  }

  undoHiding(): void {
    const key = this.written().undoHiding();
    this.changes.detectChanges();
    if (key) this.editorOf(key)?.focusText();
  }

  /** Back in the text, the GM finds the place they left. */
  togglePreview(): void {
    if (!this.isPreview()) this.leftAt = this.scroller()?.nativeElement.scrollTop ?? 0;
    this.isPreview.update(isOn => !isOn);
    afterNextRender(() => {
      const scroller = this.scroller()?.nativeElement;
      if (scroller) scroller.scrollTop = this.isPreview() ? 0 : this.leftAt;
    }, { injector: this.injector });
  }

  chooseNpc({ sheetId, name }: JournalNpc): void {
    this.written().change({ title: name, sheetId });
    this.changes.detectChanges();
    this.partEditors()[0]?.focusText();
  }

  /** For the browser's Back. */
  goBack(): void {
    if (this.preview()) this.togglePreview();
    else if (!this.written().isSaving()) this.cancel();
  }

  cancel(): void {
    if (this.written().hasTyped()) this.asking.set('close');
    else this.closed.emit();
  }

  discard(): void {
    const reason = this.asking();
    this.asking.set(null);
    if (reason === 'loadOther') {
      this.written().loadOther();
      return;
    }
    this.written().discard();
    this.closed.emit();
  }

  private editorOf(key: string): PartEditor | undefined {
    return this.partEditors().find(editor => editor.part().key === key);
  }

  private focusAfterwards(key: string): void {
    afterNextRender(() => {
      const editor = this.editorOf(key);
      if (editor) editor.focusControl();
      else this.heading().nativeElement.focus();
    }, { injector: this.injector });
  }
}
