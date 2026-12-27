import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { GmJournalIndex, GmJournalPage } from '../../../../models/journal-api.model';
import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { EVERYONE } from '../../audience/audience-changes';
import { closedLinkWarnings } from '../../audience/closed-links';
import { DeliberateTaps } from '../../audience/deliberate-taps';
import { staysWith, textsOn } from '../../audience/describe-sharing';

/** Before a page that not everyone has goes on the table: what everyone gets with it, and what not. */
@Component({
  selector: 'app-journal-show-window',
  template: `
    @for (note of notes(); track note) {
      <p>{{ note }}</p>
    }
    <button type="button" class="btn btn--primary" [attr.aria-disabled]="isWaiting() || null" (click)="confirm($event)" (keydown)="ignoreHeldEnter($event)">Share with everyone and show</button>
  `,
  styles: `
    p { margin-bottom: 8px; font-size: 1rem; color: var(--color-parchment-a85); overflow-wrap: anywhere; }
    .btn { width: 100%; min-height: 48px; margin-top: 6px; padding-inline: 12px; font-size: .9375rem; }
    .btn[aria-disabled] { opacity: .5; cursor: default; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShowWindow {
  private readonly taps = inject(DeliberateTaps);

  readonly page = input.required<GmJournalPage>();
  readonly index = input.required<GmJournalIndex>();
  readonly isWaiting = input(false);
  readonly confirmed = output<void>();

  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  protected readonly notes = computed(() => {
    const { pages, players } = this.index();
    const shared: GmJournalPage = { ...this.page(), audience: EVERYONE };
    return [...staysWith(shared, players), ...closedLinkWarnings(textsOn(shared, shared.id), pages, players, 'in it')];
  });

  protected confirm(event: MouseEvent): void {
    if (!isSecondClick(event) && !this.isWaiting() && !this.taps.isHasty(event)) this.confirmed.emit();
  }
}
