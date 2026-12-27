import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, model,
  output, viewChild,
} from '@angular/core';

import { JournalTextEditing, LinkablePage, PendingLink } from './journal-text-editing';
import {
  LineFormat, LineRange, TextEdit, continueLine, lineRange, openLink, pageLink, toggleLines, toggleWrap,
} from './markdown-edits';

type TextFormat = 'bold' | 'italic' | LineFormat;

/**
 * A box for Markdown that grows with its text. Its buttons are in `app-journal-textarea-bar`; see
 * `JournalTextEditing` for how the two meet. Every change the buttons make can be taken back with Ctrl+Z.
 *
 * A host can set `--text-box-radius` and `--text-box-background`.
 */
@Component({
  selector: 'app-journal-textarea',
  templateUrl: './journal-textarea.html',
  styleUrl: './journal-textarea.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JournalTextarea {
  readonly value = model('');
  /** The box's name for screen readers. */
  readonly label = input.required<string>();
  /** The pages a link can lead to. */
  readonly pages = input<readonly LinkablePage[]>([]);
  /** "Hide the selected lines" was pressed: the whole lines of the selection, `end` not included. */
  readonly hideLines = output<LineRange>();

  protected readonly editing = inject(JournalTextEditing);
  private readonly area = viewChild.required<ElementRef<HTMLTextAreaElement>>('area');

  /** Whether the list of pages on screen belongs to this box. */
  protected readonly isListed = computed(
    () => this.editing.box() === this && this.editing.link() !== null && this.editing.choices().length > 0,
  );

  constructor() {
    effect(() => {
      const area = this.area().nativeElement;
      // Writing the value that is there already would cost the caret and Ctrl+Z.
      if (area.value !== this.value()) area.value = this.value();
    });
    inject(DestroyRef).onDestroy(() => this.editing.left(this));
  }

  focus(): void {
    this.area().nativeElement.focus();
  }

  selection(): { from: number; to: number; words: string } {
    const { value, selectionStart: from, selectionEnd: to } = this.area().nativeElement;
    return { from, to, words: value.slice(from, to) };
  }

  format(format: TextFormat): void {
    const { value, selectionStart: start, selectionEnd: end } = this.area().nativeElement;
    this.apply(
      format === 'bold' || format === 'italic'
        ? toggleWrap(value, start, end, format === 'bold' ? '**' : '*')
        : toggleLines(value, start, end, format),
    );
  }

  writeLink({ from, to, words }: PendingLink, page: LinkablePage): void {
    const text = pageLink(page, words);
    const caret = from + text.length;
    this.apply({ from, to, text, selectionStart: caret, selectionEnd: caret });
  }

  hideSelected(): void {
    const { value, selectionStart, selectionEnd } = this.area().nativeElement;
    const range = lineRange(value, selectionStart, selectionEnd);
    this.focus();
    if (value.slice(range.start, range.end).trim()) this.hideLines.emit(range);
  }

  protected onInput(): void {
    this.value.set(this.area().nativeElement.value);
    this.lookForLink();
  }

  protected lookForLink(): void {
    const { value, selectionStart, selectionEnd } = this.area().nativeElement;
    this.editing.typed(selectionStart === selectionEnd ? openLink(value, selectionStart) : null);
  }

  protected onBlur(): void {
    if (!this.editing.link()?.isSearch) this.editing.typed(null);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.isComposing || this.editing.onListKey(event) || event.altKey || event.shiftKey) return;
    if (event.ctrlKey || event.metaKey) {
      const key = event.key.toLowerCase();
      if (key === 'b') this.format('bold');
      else if (key === 'i') this.format('italic');
      else if (key === 'k') this.editing.toggleSearch();
      else return;
      event.preventDefault();
    } else if (event.key === 'Enter') {
      const { value, selectionStart, selectionEnd } = this.area().nativeElement;
      const edit = selectionStart === selectionEnd ? continueLine(value, selectionStart) : null;
      if (!edit) return;
      event.preventDefault();
      this.apply(edit);
    }
  }

  /** Through the browser's own editing, which is what keeps Ctrl+Z working. */
  private apply({ from, to, text, selectionStart, selectionEnd }: TextEdit): void {
    const area = this.area().nativeElement;
    area.focus();
    area.setSelectionRange(from, to);
    const command = text ? 'insertText' : 'delete';
    if (!area.ownerDocument.execCommand?.(command, false, text)) {
      area.setRangeText(text, from, to);
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }
    area.setSelectionRange(selectionStart, selectionEnd);
  }
}
