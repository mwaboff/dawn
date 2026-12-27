import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';

import { JournalAudience, JournalPlayer } from '../../../../models/journal-api.model';
import { Popover } from '../../../popover/popover';
import { AudienceMark } from '../../audience/audience-mark';
import { audienceWords } from '../../audience/audience-words';
import { partReaders } from '../../audience/part-readers';
import { LinkablePage } from '../../markdown/journal-textarea/journal-text-editing';
import { JournalTextarea } from '../../markdown/journal-textarea/journal-textarea';
import { LineRange } from '../../markdown/journal-textarea/markdown-edits';
import { PartForm } from '../page-form';

/** One part of a page: who sees it now, its heading and its text. */
@Component({
  selector: 'app-journal-part-editor',
  imports: [AudienceMark, JournalTextarea, Popover],
  templateUrl: './part-editor.html',
  styleUrls: ['./part-editor.css', '../../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-hidden]': 'readers()?.kind === "GM"' },
})
export class PartEditor {
  readonly part = input.required<PartForm>();
  /** Who sees the page, and the part by itself, as the server has it. Null while that is not known. */
  readonly pageAudience = input.required<JournalAudience | null>();
  readonly audience = input.required<JournalAudience | null>();
  readonly players = input.required<readonly JournalPlayer[]>();
  readonly pages = input.required<readonly LinkablePage[]>();
  readonly canMoveUp = input(false);
  readonly canMoveDown = input(false);
  /** It has the lines that were hidden last, and nothing was changed or sent since. */
  readonly canUndoHiding = input(false);

  readonly changed = output<Partial<Pick<PartForm, 'heading' | 'text'>>>();
  readonly moved = output<-1 | 1>();
  readonly deleted = output<void>();
  readonly restored = output<void>();
  readonly linesHidden = output<LineRange>();
  readonly hidingUndone = output<void>();

  private readonly box = viewChild(JournalTextarea);
  private readonly more = viewChild<ElementRef<HTMLElement>>('more');
  private readonly undo = viewChild<ElementRef<HTMLElement>>('undo');
  /** What says that the server doesn't hide it yet. */
  readonly hiddenNote = viewChild<ElementRef<HTMLElement>>('hiddenNote');
  readonly isMenuOpen = signal(false);

  readonly readers = computed(() => {
    const [page, part] = [this.pageAudience(), this.audience()];
    return page && part && partReaders(page, part);
  });
  readonly words = computed(() => {
    const readers = this.readers();
    if (!readers) return '';
    // It would stay hidden if the page were shared, unlike the parts that follow the page.
    const staysHidden = this.pageAudience()?.kind === 'GM' && this.audience()?.kind === 'GM';
    return staysHidden ? 'Always GM only' : audienceWords(readers, this.players());
  });
  readonly name = computed(() => this.part().heading.trim());

  focusText(): void {
    this.box()?.focus();
  }

  /** The button that was pressed last is gone, or stands somewhere else. */
  focusControl(): void {
    (this.undo() ?? this.more())?.nativeElement.focus();
  }

  move(by: -1 | 1): void {
    this.isMenuOpen.set(false);
    this.moved.emit(by);
  }

  delete(): void {
    this.isMenuOpen.set(false);
    this.deleted.emit();
  }
}
