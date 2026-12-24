import { ChangeDetectionStrategy, Component, ElementRef, Injector, PLATFORM_ID, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { SaveProblem } from '../../../../../shared/components/save-problem/save-problem';
import { focusAfterRender } from '../../../../../shared/utils/focus.utils';
import { GmNotes, NOTES_MAX } from '../../gm-notes.service';

const NARROW_BREAKPOINT = 700;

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
  host: { '(window:resize)': 'onResize()' },
})
export class GmNotesPanel {
  protected readonly notes = inject(GmNotes);
  private readonly injector = inject(Injector);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly input = viewChild<ElementRef<HTMLTextAreaElement>>('input');

  readonly maxLength = NOTES_MAX;
  readonly charCount = computed(() => this.notes.text().length);

  readonly failure = computed(() => {
    const reason = this.notes.refusedBecause();
    const text = this.notes.keptOnDevice()
      ? 'Your text is kept on this device.'
      : 'Keep this page open, or your text is lost.';
    return `Not saved${reason ? `, because ${reason}` : ''}. ${text}`;
  });

  private readonly narrow = signal(false);
  readonly rows = computed(() => (this.narrow() ? 6 : 12));

  constructor() {
    this.onResize();

    // Every check offers newer notes again, so they appear soon after the GM leaves the box.
    effect(() => {
      const input = this.input()?.nativeElement;
      if (this.notes.newer() && input && input !== document.activeElement) untracked(() => this.notes.showNewer());
    });
  }

  onResize(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.narrow.set(window.innerWidth < NARROW_BREAKPOINT);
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
