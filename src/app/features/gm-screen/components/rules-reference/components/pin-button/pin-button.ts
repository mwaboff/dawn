import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { GmPanelDef } from '../../../../models/gm-panel.model';
import { PinnedRules } from '../../pinned-rules.service';

/** Keeps a rules topic at hand, or no longer. */
@Component({
  selector: 'app-pin-button',
  template: `<button
    type="button"
    class="pin"
    [attr.aria-pressed]="isPinned()"
    [attr.aria-label]="'Pin ' + topic().title"
    (click)="pins.toggle(topic())"
  >@if (isPinned()) {<span class="pin__state">Pinned</span><span class="pin__action">Unpin</span>} @else {Pin}</button>`,
  styleUrl: './pin-button.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PinButton {
  readonly topic = input.required<GmPanelDef>();
  protected readonly pins = inject(PinnedRules);
  protected readonly isPinned = computed(() => this.pins.isPinned(this.topic()));
}
