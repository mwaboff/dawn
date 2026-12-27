import { ChangeDetectionStrategy, Component, effect, inject, input, output } from '@angular/core';

import { isSecondClick } from '../../../../utils/double-click.utils';
import { DeliberateTaps } from '../../audience/deliberate-taps';
import { readFirst } from '../../audience/read-first';
import { PinWriting } from '../pin-writing';

const SHOWN_MS = 6_000;

/** Says that a pin was moved, with the way back, or that this couldn't be saved. */
@Component({
  selector: 'app-journal-pin-notice',
  template: `
    @if (writing().moves.notice(); as notice) {
      <div class="notice journal-settles">
        <p>{{ notice.text }}</p>
        @if (notice.canUndo) {
          <button type="button" class="journal-link" (click)="undo($event)">Undo</button>
        }
        @if (notice.canRetry) {
          <button type="button" class="journal-link" [attr.aria-disabled]="writing().isLooking() || null" (click)="retry($event)">Try again</button>
        }
      </div>
    }
  `,
  styles: `
    .notice { display: flex; flex-wrap: wrap; align-items: center; gap: 0 14px; padding: 4px 8px 4px 14px; border: 1px solid var(--color-accent-a30); border-radius: 6px; background: var(--color-bg-dark); font-size: 1rem; line-height: 1.4; }
    p { padding-block: 9px; overflow-wrap: anywhere; }
    .journal-link { justify-content: center; padding-inline: 8px; }
    [aria-disabled] { opacity: .5; cursor: default; }
  `,
  styleUrl: '../../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Always there, so that what appears in it is read out.
  host: { role: 'status' },
})
export class PinNoticeLine {
  private readonly taps = inject(DeliberateTaps);
  readonly writing = input.required<PinWriting>();
  /** One of its buttons was pressed, and goes. */
  readonly answered = output<void>();
  private readonly hasToRead = readFirst(() => this.writing().moves.notice()?.text);

  constructor() {
    effect(onCleanup => {
      const notice = this.writing().moves.notice();
      if (!notice || notice.stays) return;
      const timer = setTimeout(() => this.writing().moves.forgetLast(), SHOWN_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected undo(event: MouseEvent): void {
    if (isSecondClick(event) || this.taps.isHasty(event)) return;
    this.writing().moves.undo();
    this.answered.emit();
  }

  protected retry(event: MouseEvent): void {
    if (isSecondClick(event) || this.taps.isHasty(event) || this.writing().isLooking() || this.hasToRead(event)) return;
    this.writing().moves.retry();
    this.answered.emit();
  }
}
