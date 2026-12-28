import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, model,
  output, signal, untracked, viewChild,
} from '@angular/core';

import { JournalTextEditing, PendingLink } from './journal-text-editing';
import { Line } from './keep-in-sight';
import {
  LineFormat, LineRange, TextEdit, continueLine, hasNoWords, insertPicture, lineRange, openLink, pageLink, pageLinksIn, toggleLines,
} from './markdown-edits';
import { notLinkNotes } from './not-links';
import { LinkablePage, PageNames, linkAround, shortenLinks, toBoxText, toClipboard, toStored, toggleWrapAroundLinks } from './short-links';

type TextFormat = 'bold' | 'italic' | LineFormat;

/** A tap elsewhere has to reach what it was meant for before a note moves that. */
const NOTES_WAIT_MS = 300;

/**
 * A box for Markdown that grows with its text. It shows links to pages in a short form, `[[Title]]`. Its value,
 * and whatever else goes in or out, has them as they are stored (see `short-links.ts`).
 *
 * Its buttons are in `app-journal-textarea-bar`; see `JournalTextEditing` for how the two meet. Every change
 * the buttons make can be taken back with Ctrl+Z.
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
  /** "Hide the selected lines" was pressed: the whole lines of the selection in `value`, `end` not included. */
  readonly hideLines = output<LineRange>();

  protected readonly editing = inject(JournalTextEditing);
  private readonly area = viewChild.required<ElementRef<HTMLTextAreaElement>>('area');
  private readonly copy = viewChild.required<ElementRef<HTMLElement>>('copy');

  /** What stands in the box. */
  protected readonly text = signal('');
  private readonly names = computed(() => new PageNames(this.pages(), this.editing.usedNames));
  /** The value that belongs to the text in the box. */
  private shown: string | null = null;
  /** Null while nobody writes here. */
  private readonly caret = signal<number | null>(null);
  private leaving?: ReturnType<typeof setTimeout>;
  /** Says of each `[[…]]` that isn't a link why. For the host to show below the box. */
  readonly notLinks = computed(() => notLinkNotes(this.text(), this.caret(), this.names()));

  /** "Hide the selected lines" was pressed in a row without words. For the host to say. */
  readonly hasNothingToHide = computed(() => this.editing.nothingToHide() === this);

  /** Whether the list of pages on screen belongs to this box. */
  protected readonly isListed = computed(
    () => this.editing.box() === this && this.editing.link() !== null && this.editing.choices().length > 0,
  );

  constructor() {
    effect(() => {
      const value = this.value();
      untracked(() => this.show(value));
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.leaving);
      this.editing.left(this);
    });
  }

  focus(): void {
    this.area().nativeElement.focus();
  }

  hasFocus(): boolean {
    const area = this.area().nativeElement;
    return area.ownerDocument.activeElement === area;
  }

  /** Where the line with the caret is on screen. */
  caretLine(): Line {
    const { value, selectionEnd, ownerDocument } = this.area().nativeElement;
    const copy = this.copy().nativeElement;
    const caret = ownerDocument.createElement('span');
    caret.textContent = '\u200b';
    copy.replaceChildren(value.slice(0, selectionEnd), caret);
    const { top, bottom } = caret.getBoundingClientRect();
    copy.replaceChildren();
    return { top, bottom };
  }

  /** What a new link would replace, and the words it would keep. */
  selection(): { from: number; to: number; words: string } {
    const { value, selectionStart: from, selectionEnd: to } = this.area().nativeElement;
    // Inside a link, the whole of it is replaced. Words that were its page's title give way to the new one's.
    return linkAround(value, from, to, this.names()) ?? { from, to, words: value.slice(from, to) };
  }

  format(format: TextFormat): void {
    const { value, selectionStart: start, selectionEnd: end } = this.area().nativeElement;
    this.apply(
      format === 'bold' || format === 'italic'
        ? toggleWrapAroundLinks(value, start, end, format === 'bold' ? '**' : '*', this.names())
        : toggleLines(value, start, end, format),
    );
  }

  writeLink({ from, to, words }: PendingLink, page: LinkablePage): void {
    this.write(from, to, pageLink(page, toStored(words, this.names())));
  }

  /** On a line of its own, below the one with the caret. */
  writePicture(pictureId: string, words: string): void {
    const { value, selectionEnd } = this.area().nativeElement;
    this.apply(insertPicture(value, selectionEnd, pictureId, words));
  }

  hideSelected(): void {
    const { value, selectionStart, selectionEnd } = this.area().nativeElement;
    const { start, end } = lineRange(value, selectionStart, selectionEnd);
    this.focus();
    const isEmpty = hasNoWords(value.slice(start, end));
    this.editing.nothingToHide.set(isEmpty ? this : null);
    if (isEmpty) return;
    // By now a page can have a name that was only text before.
    this.report();
    const storedLength = (until: number) => toStored(value.slice(0, until), this.names()).length;
    this.hideLines.emit({ start: storedLength(start), end: storedLength(end) });
  }

  protected onInput(): void {
    this.report();
    const { value, selectionStart, selectionEnd } = this.area().nativeElement;
    this.editing.typed(selectionStart === selectionEnd ? openLink(value, selectionStart) : null);
    this.caret.set(selectionEnd);
  }

  protected onCaretMoved(): void {
    const { value, selectionStart, selectionEnd } = this.area().nativeElement;
    const open = selectionStart === selectionEnd ? openLink(value, selectionStart) : null;
    this.editing.typed(open && this.isBeingWritten(open.from, selectionStart) ? open : null);
    this.caret.set(selectionEnd);
  }

  /** The caret can also just pass through a link that is complete. */
  private isBeingWritten(from: number, caret: number): boolean {
    const isListOpen = this.editing.link()?.from === from;
    return isListOpen || linkAround(this.area().nativeElement.value, caret, caret, this.names()) === null;
  }

  protected onFocus(): void {
    clearTimeout(this.leaving);
    this.editing.focused(this);
  }

  protected onBlur(): void {
    if (!this.editing.link()?.isSearch) this.editing.typed(null);
    this.leaving = setTimeout(() => this.caret.set(null), NOTES_WAIT_MS);
  }

  /** Also for a cut, which takes the same away. */
  protected onCopy(event: ClipboardEvent): void {
    const { value, selectionStart, selectionEnd } = this.area().nativeElement;
    const copied = toClipboard(value, selectionStart, selectionEnd, this.names());
    if (!copied || !event.clipboardData) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', copied.stored);
    if (event.type === 'cut') this.apply({ from: copied.from, to: copied.to, text: '', selectionStart: copied.from, selectionEnd: copied.from });
  }

  protected onPaste(event: ClipboardEvent): void {
    const pasted = event.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n') ?? '';
    if (pageLinksIn(pasted).length === 0) return;
    event.preventDefault();
    const { selectionStart, selectionEnd } = this.area().nativeElement;
    this.write(selectionStart, selectionEnd, pasted);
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

  private show(value: string): void {
    // Writing what is there already would cost the caret and Ctrl+Z.
    if (value === this.shown) return;
    this.shown = value;
    const area = this.area().nativeElement;
    const text = toBoxText(value, this.names());
    if (area.value === text) return;
    area.value = text;
    this.takeIn(text);
    this.editing.forget(this);
  }

  private report(): void {
    const text = this.area().nativeElement.value;
    this.takeIn(text);
    this.shown = toStored(text, this.names());
    this.value.set(this.shown);
  }

  private takeIn(text: string): void {
    this.text.set(text);
    this.editing.written(this);
    this.names().remember(text);
  }

  /** Puts a text with stored links in, and the caret behind it. */
  private write(from: number, to: number, stored: string): void {
    // Right after these a link would be a picture, or plain text.
    const space = ['\\', '!'].includes(this.area().nativeElement.value[from - 1]) && pageLinksIn(stored)[0]?.from === 0 ? ' ' : '';
    const text = space + shortenLinks(stored, this.names());
    const caret = from + text.length;
    this.apply({ from, to, text, selectionStart: caret, selectionEnd: caret });
  }

  /** Through the browser's own editing, which is what keeps Ctrl+Z working. */
  private apply({ from, to, text, selectionStart, selectionEnd }: TextEdit): void {
    const area = this.area().nativeElement;
    area.focus();
    area.setSelectionRange(from, to);
    const command = text ? 'insertText' : 'delete';
    // Some changes only move the caret.
    if ((text || from !== to) && !area.ownerDocument.execCommand?.(command, false, text)) {
      area.setRangeText(text, from, to);
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }
    area.setSelectionRange(selectionStart, selectionEnd);
  }
}
