import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { AnyJournalIndex, newsOf, runningSession } from '../journal-contents';
import { JournalDot } from '../journal-dot/journal-dot';
import { LoadablePictures } from '../journal-pictures';
import { JournalSpot } from '../journal-place';
import { JournalRow } from '../journal-row/journal-row';
import { rowOfRunning } from '../session/session-days';

/** A player's first screen: what is new and what happened last time. The list stands below or beside it. */
@Component({
  selector: 'app-journal-start-view',
  imports: [JournalDot, JournalRow],
  templateUrl: './start-view.html',
  styleUrl: './start-view.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartView {
  readonly campaignId = input.required<number>();
  readonly index = input.required<AnyJournalIndex>();
  /** The list stands beside it and has "Tonight". */
  readonly isBesideList = input(false);
  readonly go = output<JournalSpot>();

  readonly pictures = new LoadablePictures(this.campaignId);
  readonly tonight = computed(() => {
    const page = this.isBesideList() ? undefined : runningSession(this.index());
    return page && { id: page.id, isNew: this.isNews(page.id), ...rowOfRunning(page.session!) };
  });
  readonly lastTime = computed(() => {
    const index = this.index();
    return 'lastTime' in index ? index.lastTime : undefined;
  });
  /** Tonight's and last time's sessions have their own places, and their dots are there. */
  readonly news = computed(() => this.allNews().filter(({ pageId }) => pageId !== this.lastTime()?.id && pageId !== runningSession(this.index())?.id));
  readonly isLastTimeNew = computed(() => this.isNews(this.lastTime()?.id));

  private readonly allNews = computed(() => newsOf(this.index()));

  private isNews(id: string | undefined): boolean {
    return this.allNews().some(({ pageId }) => pageId === id);
  }

  open(pageId: string, partId?: string): void {
    this.go.emit({ kind: 'page', pageId, partId });
  }
}
