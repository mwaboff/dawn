import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { PinWriting } from '../pin-writing';

/** "+ Pin", and "Cancel" while the spot for one is chosen. */
@Component({
  selector: 'app-journal-pin-button',
  template: `<button type="button" class="btn btn--secondary" [attr.aria-label]="isPlacing() ? null : 'Add a pin'" (click)="press($event)" (keydown)="ignoreHeldEnter($event)">
    @if (!isPlacing()) {<span aria-hidden="true">+&nbsp;</span>}{{ isPlacing() ? 'Cancel' : 'Pin' }}
  </button>`,
  styles: `
    :host { display: block; }
    /* The same size with both words, so that what stands beside it doesn't move. */
    .btn { --control-min-h: 44px; width: 100%; min-width: 6.25rem; padding-inline: 12px; font-size: .9375rem; background: var(--color-bg-dark); }
    .btn:hover { background: var(--color-wood); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PinButton {
  readonly writing = input.required<PinWriting>();
  protected readonly isPlacing = computed(() => this.writing().placing() !== null);
  protected readonly ignoreHeldEnter = ignoreHeldEnter;

  protected press(event: MouseEvent): void {
    // The second one of two would take back the first.
    if (isSecondClick(event)) return;
    if (this.isPlacing()) this.writing().placing.set(null);
    else this.writing().startPlacing();
  }
}
