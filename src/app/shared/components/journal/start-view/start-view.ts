import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { JournalPicture } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { AnyJournalIndex, newsOf, runningSession } from '../journal-contents';
import { JournalDot } from '../journal-dot/journal-dot';
import { LoadablePictures } from '../journal-pictures';
import { JournalSpot } from '../journal-place';
import { JournalRow } from '../journal-row/journal-row';

/** A player's first screen: what is new and what happened last time. The list stands below or beside it. */
@Component({
  selector: 'app-journal-start-view',
  imports: [JournalDot, JournalRow],
  templateUrl: './start-view.html',
  styleUrl: './start-view.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartView {
  private readonly journal = inject(JournalService);

  readonly campaignId = input.required<number>();
  readonly index = input.required<AnyJournalIndex>();
  /** The list stands beside it and has "Tonight". */
  readonly isBesideList = input(false);
  readonly go = output<JournalSpot>();

  readonly pictures = new LoadablePictures();
  readonly tonight = computed(() => (this.isBesideList() ? undefined : runningSession(this.index())));
  readonly lastTime = computed(() => {
    const index = this.index();
    return 'lastTime' in index ? index.lastTime : undefined;
  });
  /** Last time's session has its own place, and its dot is there. */
  readonly news = computed(() => this.allNews().filter(({ pageId }) => pageId !== this.lastTime()?.id));
  readonly isLastTimeNew = computed(() => this.allNews().some(({ pageId }) => pageId === this.lastTime()?.id));

  private readonly allNews = computed(() => newsOf(this.index()));

  open(pageId: string, partId?: string): void {
    this.go.emit({ kind: 'page', pageId, partId });
  }

  pictureUrl(picture: JournalPicture): string {
    return this.journal.pictureUrl(this.campaignId(), picture.id);
  }
}
