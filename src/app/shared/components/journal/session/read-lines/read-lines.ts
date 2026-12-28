import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { JournalPage } from '../../../../models/journal-api.model';
import { JournalLive } from '../../journal-live.service';
import { JournalSpot } from '../../journal-place';
import { LineText } from '../line-text/line-text';
import { readAlong } from '../read-along';
import { stayAtEnd } from '../stay-at-end';

/** The lines of a session for a player: while it runs as they are written, afterwards folded away below the recap. */
@Component({
  selector: 'app-journal-read-lines',
  imports: [LineText, NgTemplateOutlet],
  template: `
    @if (isRunning()) {
      <ul role="log" aria-label="Tonight" [attr.aria-busy]="isLive()"><ng-container [ngTemplateOutlet]="items" /></ul>
    } @else if (lines().length > 0) {
      <details class="journal-fold" [open]="page().parts.length === 0">
        <summary>Lines from the evening</summary>
        <ul><ng-container [ngTemplateOutlet]="items" /></ul>
      </details>
    }

    <ng-template #items>
      @for (line of lines(); track line.id) {
        @let isForYou = line.forYou && !page().forYou;
        <li [class.for-you]="isForYou">
          @if (isForYou) {
            <p>Not everyone has this</p>
          }
          <app-journal-line-text [campaignId]="campaignId()" [line]="line" [pictures]="page().pictures ?? []" [pages]="pages()" (openPage)="go.emit({ kind: 'page', pageId: $event })" />
        </li>
      } @empty {
        <li class="none">Nothing yet.</li>
      }
    </ng-template>
  `,
  styles: `
    :host { display: block; }
    ul { display: grid; gap: 14px; padding-top: 8px; list-style: none; }
    .for-you { padding-left: 13px; border-left: 4px solid var(--color-accent); }
    .for-you > p { font-size: .9375rem; color: var(--color-accent-bright); }
    .none { color: var(--color-parchment-a70); }
  `,
  styleUrl: '../../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadLines {
  private readonly live = inject(JournalLive);

  readonly campaignId = input.required<number>();
  readonly page = input.required<JournalPage>();
  /** The pages this reader has, for the links. */
  readonly pages = input.required<readonly { id: string }[]>();
  readonly go = output<JournalSpot>();

  protected readonly isRunning = computed(() => this.page().session?.running === true);
  protected readonly lines = readAlong(computed(() => this.page().lines), computed(() => {
    const typed = this.live.typedLine();
    return typed?.pageId === this.page().id ? typed : null;
  }));
  protected readonly isLive = computed(() => this.lines().some(({ live }) => live));

  constructor() {
    stayAtEnd(this.isRunning);
  }
}
