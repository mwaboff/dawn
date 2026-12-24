import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';

import { EscapeStack } from '../../../../../../shared/services/escape-stack.service';

/** Ids must be unique in the document. */
let nextTipId = 0;

/**
 * Says why the control inside it can't be used, when the player points at it, reaches it with the
 * keyboard or presses it anyway. It floats above the card, so nothing on the card moves.
 *
 * @example
 * <app-reason-tip #tip [text]="blocked()">
 *   <button [attr.aria-disabled]="blocked() ? true : null" [attr.aria-describedby]="tip.describedBy()">…</button>
 * </app-reason-tip>
 */
@Component({
  selector: 'app-reason-tip',
  imports: [CdkConnectedOverlay],
  templateUrl: './reason-tip.html',
  styleUrl: './reason-tip.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  hostDirectives: [CdkOverlayOrigin],
  host: {
    '(mouseenter)': 'show()',
    '(focusin)': 'show()',
    '(click)': 'show()',
    '(mouseleave)': 'hide()',
    '(focusout)': 'hide()',
  },
})
export class ReasonTip {
  /** Null when the control can be used. */
  readonly text = input.required<string | null>();

  protected readonly origin = inject(CdkOverlayOrigin);
  protected readonly textId = `reason-tip-${nextTipId++}`;
  readonly describedBy = computed(() => (this.text() ? this.textId : null));

  private readonly wanted = signal(false);
  protected readonly open = computed(() => this.wanted() && this.text() !== null);

  /**
   * Above the control or below it, lined up with one of its sides near an edge of the screen. Never
   * pushed onto the screen, because it would then stay there when its control scrolls away.
   */
  protected readonly positions = (['center', 'start', 'end'] as const).flatMap<ConnectedPosition>(side => [
    { originX: side, originY: 'top', overlayX: side, overlayY: 'bottom', offsetY: -6 },
    { originX: side, originY: 'bottom', overlayX: side, overlayY: 'top', offsetY: 6 },
  ]);

  constructor() {
    const escapeStack = inject(EscapeStack);
    effect(onCleanup => {
      if (this.open()) onCleanup(escapeStack.add(() => this.hide()));
    });
  }

  /** Only for a control that is already blocked, so the press that uses the last Hope shows nothing. */
  protected show(): void {
    this.wanted.set(this.text() !== null);
  }

  protected hide(): void {
    this.wanted.set(false);
  }
}
