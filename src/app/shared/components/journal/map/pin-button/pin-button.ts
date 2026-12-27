import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { DeliberateTaps } from '../../audience/deliberate-taps';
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
    .btn { --control-min-h: 44px; width: 100%; min-width: 5.5rem; padding-inline: 10px; font-size: .9375rem; background: var(--color-bg-dark); }
    .btn:hover { background: var(--color-wood); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PinButton {
  private readonly taps = inject(DeliberateTaps);
  readonly writing = input.required<PinWriting>();
  protected readonly isPlacing = computed(() => this.writing().placing() !== null);
  protected readonly ignoreHeldEnter = ignoreHeldEnter;

  protected press(event: MouseEvent): void {
    // The second one of two would take back the first. Right after a tap on something else, that one still counts.
    if (isSecondClick(event) || this.taps.isHasty(event)) return;
    if (this.isPlacing()) this.writing().placing.set(null);
    else this.writing().startPlacing();
  }
}
