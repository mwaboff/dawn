import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { JournalPlayer } from '../../../../models/journal-api.model';
import { namesOf } from '../audience-words';

/** A player in a small window: their character, and below it who plays it. */
@Component({
  selector: 'app-journal-player-name',
  template: `
    <span class="initial" aria-hidden="true">{{ name().charAt(0) }}</span>
    <span class="names">
      <span class="name">{{ name() }}</span>
      @if (player().characterNames.length > 0) {
        <span class="played-by">{{ player().name }}</span>
      }
    </span>
  `,
  styles: `
    :host { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; }
    .initial {
      flex: none;
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border: 1px solid var(--color-accent-a75);
      border-radius: 50%;
      background: color-mix(in srgb, var(--color-accent) 7%, transparent);
      font-family: var(--font-display);
      font-size: .875rem;
      font-weight: 700;
      color: var(--color-accent-bright);
    }
    .names { min-width: 0; line-height: 1.3; overflow-wrap: anywhere; }
    .name, .played-by { display: block; }
    .played-by { font-size: .875rem; color: var(--color-parchment-a70); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlayerName {
  readonly player = input.required<JournalPlayer>();
  readonly name = computed(() => namesOf(this.player()).join(', '));
}
