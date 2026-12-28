import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, input, output } from '@angular/core';

import { GmJournalIndex, GmJournalPage } from '../../../../models/journal-api.model';
import { DeliberateTaps, SETTLE_MS } from '../../../../services/deliberate-taps.service';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { EVERYONE } from '../../audience/audience-changes';
import { changedBehind } from '../../audience/changed-behind';
import { goesWith, staysWith, warningsAbout } from '../../audience/describe-sharing';
import { readFirst } from '../../audience/read-first';

/** Before a page that not everyone has goes on the table: what everyone gets with it, and what not. */
@Component({
  selector: 'app-journal-show-window',
  template: `
    @let shown = page();
    @if (hasChanged() || behind.hasChanged()) {
      <p role="status">This page has changed in the meantime.</p>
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

  protected readonly behind = changedBehind(() => this.page().id);
  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  protected readonly notes = computed(() => {
    const index = this.index();
    const shared: GmJournalPage = { ...this.page(), audience: EVERYONE };
    return [...goesWith(shared), ...staysWith(shared, index.players), ...warningsAbout(shared, shared.id, index)];
  });

  /** The button moves when a line above it comes or goes. */
  private readonly hasJustMoved = this.taps.watch(() => this.notes().join());
  private readonly hasToRead = readFirst(() => (this.hasChanged() ? this.notes().join() : null));
  private shownAt = Infinity;

  constructor() {
    afterNextRender(() => (this.shownAt = performance.now()));
  }

  /** The window can come back by itself, under a finger that tapped twice. */
  private hasJustOpened({ timeStamp }: MouseEvent): boolean {
    return timeStamp - this.shownAt < SETTLE_MS;
  }

  protected confirm(event: MouseEvent, shown: GmJournalPage): void {
    if (!this.taps.isMeant(event) || this.isWaiting()) return;
    if (!this.hasJustMoved(event) && !this.hasJustOpened(event) && !this.hasToRead(event) && !this.behind.hasToRead(event)) this.confirmed.emit(shown);
  }
}
