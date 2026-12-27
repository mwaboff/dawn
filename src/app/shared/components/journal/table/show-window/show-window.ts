import { ChangeDetectionStrategy, Component, afterRenderEffect, computed, inject, input, output } from '@angular/core';

import { GmJournalIndex, GmJournalPage } from '../../../../models/journal-api.model';
import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { EVERYONE } from '../../audience/audience-changes';
import { closedLinkWarnings } from '../../audience/closed-links';
import { DeliberateTaps, SETTLE_MS } from '../../audience/deliberate-taps';
import { staysWith, textsOn } from '../../audience/describe-sharing';

/** To read what is different now, before a tap can share it. */
const CHANGED_SETTLE_MS = 1000;

/** Before a page that not everyone has goes on the table: what everyone gets with it, and what not. */
@Component({
  selector: 'app-journal-show-window',
  template: `
    @let shown = page();
    @if (hasChanged()) {
      <p role="status">Who can see this page has changed in the meantime.</p>
    }
    @for (note of notes(); track note) {
      <p>{{ note }}</p>
    }
    <button type="button" class="btn btn--primary" [attr.aria-disabled]="isWaiting() || null" (click)="confirm($event, shown)" (keydown)="ignoreHeldEnter($event)">Share with everyone and show</button>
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
  /** The GM was asked before, and something else was true. */
  readonly hasChanged = input(false);
  /** With the page as it was on the screen. */
  readonly confirmed = output<GmJournalPage>();

  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  protected readonly notes = computed(() => {
    const { pages, players } = this.index();
    const shared: GmJournalPage = { ...this.page(), audience: EVERYONE };
    return [...staysWith(shared, players), ...closedLinkWarnings(textsOn(shared, shared.id), pages, players, 'in it')];
  });

  /** The button moves when a line above it comes or goes. */
  private readonly hasJustMoved = this.taps.watch(() => this.notes().join());
  private shownAt = Infinity;

  constructor() {
    afterRenderEffect(() => {
      // Counts anew when it says that something has changed.
      this.hasChanged();
      this.shownAt = performance.now();
    });
  }

  /** The window can come back by itself, under a finger that tapped twice. */
  private hasJustOpened({ timeStamp }: MouseEvent): boolean {
    return timeStamp - this.shownAt < (this.hasChanged() ? CHANGED_SETTLE_MS : SETTLE_MS);
  }

  protected confirm(event: MouseEvent, shown: GmJournalPage): void {
    if (!isSecondClick(event) && !this.isWaiting() && !this.taps.isHasty(event) && !this.hasJustMoved(event) && !this.hasJustOpened(event)) this.confirmed.emit(shown);
  }
}
