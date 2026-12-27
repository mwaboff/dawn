import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, effect, inject, input, output, viewChild } from '@angular/core';

import { GmJournalIndex, GmJournalPage, JournalAudience } from '../../../../models/journal-api.model';
import { AudienceControl } from '../../audience/audience-control/audience-control';
import { AudienceLabel } from '../../audience/audience-label/audience-label';
import { audienceWords } from '../../audience/audience-words';
import { PartSign, UNSURE_WORDS, partReaders, signUnless } from '../../audience/part-readers';
import { JournalSpot } from '../../journal-place';
import { JournalSharing } from '../../journal-sharing';
import { JournalSession } from '../journal-session';
import { isPerhapsShared } from '../line-drafts.service';
import { LineEditor } from '../line-editor/line-editor';
import { LineText } from '../line-text/line-text';
import { GmLine } from '../session-writing';
import { stayAtEnd } from '../stay-at-end';

const SAVING: PartSign = { readers: null, words: UNSURE_WORDS.saving, isOwn: true, unsure: 'saving' };

/** What is typed at the table, line by line, with who sees each. A tap on one changes it. */
@Component({
  selector: 'app-journal-gm-lines',
  imports: [AudienceControl, AudienceLabel, LineEditor, LineText, NgTemplateOutlet],
  templateUrl: './gm-lines.html',
  styleUrls: ['./gm-lines.css', '../../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GmLines {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  readonly campaignId = input.required<number>();
  readonly page = input.required<GmJournalPage>();
  readonly index = input.required<GmJournalIndex>();
  readonly sharing = input.required<JournalSharing>();
  readonly session = input.required<JournalSession>();
  readonly go = output<JournalSpot>();

  private readonly editor = viewChild(LineEditor);
  protected readonly isRunning = computed(() => this.page().session?.running === true);
  protected readonly saving = SAVING;
  protected readonly writing = computed(() => this.session().lines);
  protected readonly canWrite = computed(() => this.session().mayWrite());
  protected readonly rows = computed(() => this.writing().linesOf(this.page()).map(line => ({
    ...line,
    // One that the server has not said anything about is for the GM alone as far as anybody knows.
    sign: line.stored && this.signOf(line),
    meantFor: this.meantFor(line),
    isHidden: this.readersOf(line).kind === 'GM',
    isPerhapsShared: line.waiting !== null && isPerhapsShared(line.waiting),
    canTap: this.canWrite() && !line.isInField && (!line.waiting || line.isStuck),
  })));
  protected readonly editedKey = computed(() => {
    const edited = this.canWrite() ? this.writing().edited() : null;
    return edited?.pageId === this.page().id ? edited.key : null;
  });

  constructor() {
    const goToEnd = stayAtEnd(() => this.isRunning() && !this.editor());
    let known: number | undefined;
    afterRenderEffect(() => {
      const written = this.writing().written();
      // Whoever writes a line wants to see it stand there, also if they had scrolled up.
      if (known !== undefined && written !== known) goToEnd();
      known = written;
    });
    effect(() => {
      this.session().keyboardLift();
      this.editor()?.bringIntoSight();
    });
    let before: string | null = null;
    effect(() => {
      const key = this.editedKey();
      if (before && !key) this.focusLine(before);
      before = key;
    });
  }

  protected edit(line: GmLine, event: MouseEvent): void {
    const isLink = (event.target as Element).closest('a, button') !== null && (event.currentTarget as Element).tagName !== 'BUTTON';
    // Whoever has marked words wants to copy them.
    if (isLink || getSelection()?.isCollapsed === false) return;
    this.writing().startEditing(line, this.page().id);
  }

  /** Back to the line, for whoever works by keyboard. */
  private focusLine(key: string): void {
    afterNextRender(() => {
      const row = Array.from(this.host.querySelectorAll<HTMLElement>('[data-line]')).find(({ dataset }) => dataset['line'] === key);
      if (document.activeElement === document.body) row?.querySelector<HTMLElement>('.change')?.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  /** A new line for everyone opens the page for them. */
  private readersOf({ waiting, stored }: GmLine): JournalAudience {
    return stored ? partReaders(this.page().audience, stored.audience) : waiting!.audience;
  }

  /** On a phone "GM only" would take the room of the line, and its lock says the same. */
  protected hasWords({ readers, unsure }: PartSign): boolean {
    return unsure !== undefined || readers?.kind !== 'GM' || this.session().isWide();
  }

  /** There the eye alone says "Everyone", as for most lines. */
  protected hasWordsInButton(sign: PartSign): boolean {
    return sign.unsure !== undefined || (sign.readers?.kind !== 'ALL' && this.hasWords(sign));
  }

  private meantFor(line: GmLine): PartSign {
    const readers = this.readersOf(line);
    return { readers, words: audienceWords(readers, this.index().players), isOwn: true };
  }

  private signOf(line: GmLine): PartSign {
    return signUnless(this.sharing().unsure(this.page().id, line.stored!.id), this.meantFor(line));
  }
}
