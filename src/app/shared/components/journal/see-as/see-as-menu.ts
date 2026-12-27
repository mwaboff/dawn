import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import { JournalPlayer } from '../../../models/journal-api.model';
import { Popover } from '../../popover/popover';
import { PlayerName } from '../audience/player-name/player-name';

/** What a GM needs now and then: looking at the Journal as one of the players. */
@Component({
  selector: 'app-journal-see-as-menu',
  imports: [PlayerName, Popover],
  template: `
    <button #opener type="button" class="journal-icon" aria-label="More" aria-haspopup="dialog" [attr.aria-expanded]="isOpen()" (click)="isOpen.set(!isOpen())">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 10.4a1.6 1.6 0 1 0 .01 0zM12 10.4a1.6 1.6 0 1 0 .01 0zM19 10.4a1.6 1.6 0 1 0 .01 0z" /></svg>
    </button>
    @if (isOpen()) {
      <app-popover title="See the Journal as" [origin]="opener" (closed)="isOpen.set(false)">
        @for (player of players(); track player.userId) {
          <button type="button" class="journal-option" (click)="choose(player)"><app-journal-player-name [player]="player" /></button>
        }
      </app-popover>
    }
  `,
  styleUrl: '../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeeAsMenu {
  readonly players = input.required<readonly JournalPlayer[]>();
  readonly chosen = output<JournalPlayer>();
  readonly isOpen = signal(false);

  choose(player: JournalPlayer): void {
    this.isOpen.set(false);
    this.chosen.emit(player);
  }
}
