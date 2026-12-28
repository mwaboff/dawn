import { ChangeDetectionStrategy, Component, ElementRef, effect, input, output, viewChild } from '@angular/core';

/** What the server takes. */
const MOST_LETTERS = 2000;

/** The box that a line is written in. It grows with its text up to a few rows, and then scrolls. */
@Component({
  selector: 'app-journal-line-box',
  template: `
    <div class="box" [attr.data-value]="value()">
      <textarea #area rows="1" [attr.aria-label]="label()" [placeholder]="placeholder()" [attr.maxlength]="mostLetters"
        (beforeinput)="refuseRedo($event)" (input)="typed.emit(area.value)"></textarea>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    /* As tall as a copy of its text that lies unseen beneath it. */
    .box { display: grid; grid-template-columns: minmax(0, 1fr); }
    .box::after, textarea {
      grid-area: 1 / 1;
      min-width: 0;
      min-height: 48px;
      max-height: 10.5rem;
      padding: 10px 13px;
      border: 1px solid transparent;
      font-family: var(--font-body);
      font-size: 1.0625rem;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .box::after { content: attr(data-value) ' '; visibility: hidden; overflow: hidden; }
    textarea {
      width: 100%;
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;
      resize: none;
      color: var(--color-parchment);
      background: color-mix(in srgb, var(--color-text-darker) 45%, var(--color-bg-dark));
      border-color: var(--color-accent-a30);
      border-radius: 4px;
    }
    textarea::placeholder { color: var(--color-parchment-a65); opacity: 1; }
    textarea:focus, :host(.is-live) textarea { outline: none; border-color: var(--color-accent); }
    :host(.is-live) textarea { box-shadow: 0 0 0 1px var(--color-accent); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineBox {
  readonly value = input.required<string>();
  /** For screen readers. */
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly typed = output<string>();

  protected readonly mostLetters = MOST_LETTERS;
  private readonly area = viewChild.required<ElementRef<HTMLTextAreaElement>>('area');

  constructor() {
    effect(() => this.show(this.value()));
  }

  /** At once. A new `value` arrives here only in the next round, and not at all if it is the one of the last round. */
  show(text: string): void {
    const area = this.area().nativeElement;
    // Writing what is there already would cost the caret and Ctrl+Z.
    if (area.value !== text) area.value = text;
  }

  /** Without "Redo": a line that was sent is finished, and the box is there for the next one. */
  protected refuseRedo(event: InputEvent): void {
    if (event.inputType === 'historyRedo') event.preventDefault();
  }

  /** With the caret at the end. */
  focus(): void {
    const area = this.area().nativeElement;
    area.focus({ preventScroll: true });
    area.setSelectionRange(area.value.length, area.value.length);
  }
}
