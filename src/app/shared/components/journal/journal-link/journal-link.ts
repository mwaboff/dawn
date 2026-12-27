import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { campaignJournalPath } from '../../../utils/campaign-routes.utils';
import { JournalDot } from '../journal-dot/journal-dot';
import { JournalLive } from '../journal-live.service';
import { TableBar } from '../table/table-bar/table-bar';
import { comingFrom } from './journal-origin';

/** The way from a character sheet to the Journal, with a dot while something in it is new, and what is on the table. */
@Component({
  selector: 'app-journal-link',
  imports: [JournalDot, RouterLink, TableBar],
  template: `
    @if (isOpenToUser()) {
      <a class="btn-quiet" [routerLink]="path()" [state]="fromSheet">Journal @if (hasNews()) {<app-journal-dot />}</a>
      <app-journal-table-bar [campaignId]="campaignId()" [note]="live.status()?.table ?? null" [isGm]="live.status()?.role === 'GM'" />
    }
  `,
  styles: ':host { display: contents; } :host:empty { display: none; } a { display: inline-flex; align-items: center; gap: .625rem; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [JournalLive],
})
export class JournalLink {
  protected readonly live = inject(JournalLive);

  readonly campaignId = input.required<number>();

  protected readonly fromSheet = comingFrom('Sheet');
  protected readonly path = computed(() => campaignJournalPath(this.campaignId()));
  protected readonly isOpenToUser = computed(() => this.live.status() !== null && this.live.connection() !== 'gone');
  protected readonly hasNews = computed(() => this.live.status()?.hasNews === true);

  constructor() {
    effect(() => {
      const campaignId = this.campaignId();
      untracked(() => this.live.start(campaignId));
    });
  }
}
