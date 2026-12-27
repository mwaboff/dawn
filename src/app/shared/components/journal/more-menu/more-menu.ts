import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';

import { JournalPlayer } from '../../../models/journal-api.model';
import { ignoreHeldEnter, isSecondClick } from '../../../utils/double-click.utils';
import { Popover } from '../../popover/popover';
import { DeliberateTaps } from '../audience/deliberate-taps';
import { PlayerName } from '../audience/player-name/player-name';
import { FearSharing } from '../table/fear-sharing';

/** What a GM needs now and then: whether players see the Fear, and looking at the Journal as one of them. */
@Component({
  selector: 'app-journal-more-menu',
  imports: [PlayerName, Popover],
  template: `
    <button #opener type="button" class="journal-icon" aria-label="More" aria-haspopup="dialog" [attr.aria-expanded]="isOpen()" (click)="toggle()">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 10.4a1.6 1.6 0 1 0 .01 0zM12 10.4a1.6 1.6 0 1 0 .01 0zM19 10.4a1.6 1.6 0 1 0 .01 0z" /></svg>
    </button>
    @if (isOpen()) {
      <app-popover title="Journal" [origin]="opener" (closed)="isOpen.set(false)">
        @if (fear(); as fear) {
          <button type="button" role="switch" class="journal-option fear" aria-labelledby="players-see-fear" aria-describedby="players-see-fear-note" [attr.aria-checked]="fear.isShared() && !fear.isNotKnown()"
            [attr.aria-disabled]="fear.isSaving() || fear.isNotKnown() || null" (click)="toggleFear($event, fear)" (keydown)="ignoreHeldEnter($event)">
            <span id="players-see-fear">Players see Fear</span>
            <span class="switch-track" aria-hidden="true"></span>
          </button>
          <p id="players-see-fear-note" class="note" role="status">{{ fear.isNotKnown() ? 'No answer. It isn’t known whether they see it.' : fear.hasFailed() ? 'Couldn’t save this. Nothing has changed.' : '' }}</p>
        }
        @if (players().length > 0) {
          <h3 [class.after-fear]="fear()">See the Journal as</h3>
          @for (player of players(); track player.userId) {
            <button type="button" class="journal-option" (click)="choose(player)"><app-journal-player-name [player]="player" /></button>
          }
        }
      </app-popover>
    }
  `,
  styles: `
    .fear { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .fear[aria-disabled] { cursor: default; }
    .fear[aria-disabled] .switch-track { opacity: .5; transition: opacity 0s .4s; }
    .note { font-size: .9375rem; color: var(--color-error-text-on-dark); }
    h3 { padding: 4px 0; font-family: var(--font-body); font-size: .9375rem; font-weight: 400; color: var(--color-parchment-a70); }
    .after-fear { margin-top: 6px; padding-top: 12px; border-top: 1px solid var(--color-accent-a30); }
  `,
  styleUrl: '../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoreMenu {
  private readonly taps = inject(DeliberateTaps);

  /** Left out where it can't be changed. */
  readonly fear = input<FearSharing | null>(null);
  readonly players = input.required<readonly JournalPlayer[]>();
  readonly chosen = output<JournalPlayer>();
  readonly isOpen = signal(false);
  protected readonly ignoreHeldEnter = ignoreHeldEnter;

  protected toggle(): void {
    // What went wrong the last time is old news.
    if (!this.isOpen()) this.fear()?.hasFailed.set(false);
    this.isOpen.update(isOpen => !isOpen);
  }

  choose(player: JournalPlayer): void {
    this.isOpen.set(false);
    this.chosen.emit(player);
  }

  protected toggleFear(event: MouseEvent, fear: FearSharing): void {
    if (!isSecondClick(event) && !this.taps.isHasty(event)) fear.toggle();
  }
}
