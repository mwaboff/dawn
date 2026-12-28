import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timer } from 'rxjs';

import { SETTLE_MS } from '../../../../services/deliberate-taps.service';
import { Popover } from '../../../popover/popover';
import { LoadablePictures } from '../../journal-pictures';
import { quoted } from '../../quoted';
import { ReadablePin, pinName } from '../map-pin';

/**
 * A pin that was tapped: its name in full, and the page it leads to. Content marked `pin-who` stands below the name,
 * buttons marked `pin-action` beside "Point here".
 */
@Component({
  selector: 'app-journal-pin-card',
  imports: [Popover],
  template: `
    <app-popover [title]="name()" [origin]="origin()" (closed)="closed.emit()">
      <div class="journal-settles">
        @if (pin().forYou) {
          <p class="for-you">Not everyone has this</p>
        }
        <ng-content select="[pin-who]" />
        @if (pin().link; as link) {
          @if (pictures.of(link); as picture) {
            <img [src]="pictures.url(picture, 'small')" alt="" (error)="pictures.drop(picture)" />
          }
          @if (link.summary) {
            <p>{{ link.summary }}</p>
          }
          <button type="button" class="btn btn--primary" (click)="opened.emit(link.id)">{{ link.title === name() ? 'Open' : 'Open ' + quoted(link.title) }}</button>
        }
        <div class="actions">
          @if (canPoint()) {
            <button type="button" class="btn btn--secondary" (click)="point()">Point here</button>
          }
          <ng-content select="[pin-action]" />
        </div>
      </div>
    </app-popover>
  `,
  styles: `
    .journal-settles { display: grid; gap: 12px; padding-top: 4px; }
    .for-you { font-size: .875rem; color: var(--color-accent-bright); }
    p { font-size: 1.0625rem; }
    /* Its box has its size before the picture is there. */
    img { display: block; width: 100%; height: 160px; object-fit: cover; object-position: 50% 20%; border-radius: 4px; background: var(--color-bg-darker); }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .actions:empty { display: none; }
    .btn { --control-min-h: 48px; font-size: 1rem; overflow-wrap: anywhere; }
    .actions .btn { flex: 1 0 auto; padding-inline: 10px; }
  `,
  styleUrl: '../../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PinCard {
  readonly campaignId = input.required<number>();
  readonly pin = input.required<ReadablePin>();
  /** The pin on the map. */
  readonly origin = input.required<HTMLElement>();
  readonly canPoint = input.required<boolean>();
  /** With the ID of its page. */
  readonly opened = output<string>();
  readonly pointed = output<void>();
  readonly closed = output<void>();

  protected readonly quoted = quoted;
  protected readonly name = computed(() => pinName(this.pin()));
  protected readonly pictures = new LoadablePictures(this.campaignId);
  private readonly destroyRef = inject(DestroyRef);
  private hasPointed = false;

  /** The window stays for a moment, so that the second tap of two isn't for whatever lies below it. */
  protected point(): void {
    if (this.hasPointed) return;
    this.hasPointed = true;
    this.pointed.emit();
    timer(SETTLE_MS).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.closed.emit());
  }
}
