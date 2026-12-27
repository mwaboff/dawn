import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, untracked, viewChild } from '@angular/core';

import { SaveProblem } from '../../../../../shared/components/save-problem/save-problem';
import { focusAfterRender } from '../../../../../shared/utils/focus.utils';
import { GmNotes, NOTES_MAX } from '../../gm-notes.service';
import { keepTextInView } from './keep-text-in-view';

/** With this many characters left or fewer, the GM sees the count. */
const COUNT_FROM = 5_000;

/**
 * GM-only session notes; {@link GmNotes} saves them. This panel does NOT decide whether the user may
 * see it -- the campaign page shell gates the whole screen on `canManage`. `gmNotes` being absent from
 * the payload means *either* empty *or* not permitted, so it can never be read as a permission signal.
 */
@Component({
  selector: 'app-gm-notes-panel',
  templateUrl: './gm-notes-panel.html',
  styleUrl: './gm-notes-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SaveProblem],
})
export class GmNotesPanel {
  protected readonly notes = inject(GmNotes);
  private readonly injector = inject(Injector);

  private readonly input = viewChild<ElementRef<HTMLTextAreaElement>>('input');

  readonly maxLength = NOTES_MAX;
  readonly charCount = computed(() => this.notes.text().length);
  readonly showsCount = computed(() => this.charCount() >= NOTES_MAX - COUNT_FROM);

  readonly failure = computed(() => {
    const reason = this.notes.refusedBecause();
    const text = this.notes.keptOnDevice()
      ? 'Your text is kept on this device.'
      : 'Keep this page open, or your text is lost.';
    return `Not saved${reason ? `, because ${reason}` : ''}. ${text}`;
  });

  constructor() {
    afterNextRender(() => {
      const input = this.input()?.nativeElement;
      if (input) input.scrollTop = this.notes.scrollTop;
    });
    keepTextInView(this.input);
    // Every check offers newer notes again, so they appear soon after the GM leaves the box.
    effect(() => {
      const input = this.input()?.nativeElement;
      if (this.notes.newer() && input && input !== document.activeElement) untracked(() => this.notes.showNewer());
    });
  }

  onRetry(): void {
    this.notes.retry();
    this.returnToText();
  }

  onKeepBoth(): void {
    this.notes.keepBoth();
    this.returnToText();
  }

  onUseTheirs(): void {
    this.notes.useTheirs();
    this.returnToText();
  }

  onShowNewer(): void {
    this.notes.showNewer();
    this.returnToText();
  }

  /** The button that was pressed is gone, and the focus with it. */
  private returnToText(): void {
    focusAfterRender(() => this.input(), this.injector);
  }
}
