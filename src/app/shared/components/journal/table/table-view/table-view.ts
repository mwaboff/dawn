import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { SaveProblem } from '../../../save-problem/save-problem';
import { isOnlyPicture } from '../../journal-contents';
import { JournalSpot } from '../../journal-place';
import { PageView } from '../../page-view/page-view';
import { ShownPicture } from '../../picture/shown-picture';
import { GameTable } from '../game-table.service';
import { LastLines } from '../last-lines/last-lines';
import { PlayerFear } from '../player-fear/player-fear';
import { TableContents } from '../table-contents';

/** What everyone at the table looks at. It follows the GM: another page takes the place of this one. */
@Component({
  selector: 'app-journal-table-view',
  imports: [LastLines, NgTemplateOutlet, PageView, PlayerFear, SaveProblem, ShownPicture],
  template: `
    <p class="sr-only" role="status">{{ shown() ? 'On the table: ' + shown()!.title : 'Nothing is on the table.' }}</p>
    @for (page of pages(); track page.id) {
      @if (page.ownPicture; as picture) {
        <app-journal-picture class="picture" [class.is-whole]="page.kind === 'PICTURE'" [class.has-line]="hasTonight() && lines().length > 0" [campaignId]="campaignId()" [picture]="picture" [label]="page.title" />
      }
      <app-journal-page-view [campaignId]="campaignId()" [page]="page.toRead" [pages]="known()" [canOpenSheets]="canOpenSheets()" [canPoint]="canPoint()" (go)="go.emit($event)">
        <!-- Inside, because a map leaves room for what belongs to its page, and takes every drag. -->
        <ng-container [ngTemplateOutlet]="tonight" />
      </app-journal-page-view>
    } @empty {
      @if (!shown()) {
        <p class="nothing" aria-hidden="true">Nothing is on the table.</p>
      } @else if (contents().isLoading()) {
        <p class="journal-loading" role="status">Loading</p>
      }
      <ng-container [ngTemplateOutlet]="tonight" />
    }
    @if (contents().hasFailed()) {
      <app-save-problem message="Couldn’t load the table." retryLabel="Try again to load the table" (retry)="contents().load()" />
    }

    <ng-template #tonight>
      @if (hasTonight()) {
        @if (lines().length > 0) {
          <app-journal-last-lines [class.is-newest]="hasOnlyNewest()" [campaignId]="campaignId()" [lines]="lines()" [pictures]="contents().pictures()" [pages]="known()" (go)="go.emit($event)" />
        }
        @if (contents().fear(); as fear) {
          <app-journal-player-fear [fear]="fear" />
        }
      }
    </ng-template>
  `,
  styles: `
    .picture { margin-bottom: 18px; }
    .picture:not(.is-whole) { --max-height: 54dvh; --picture-fit: cover; --picture-position: 50% 20%; width: 100%; }
    .is-whole { --max-height: 72dvh; }
    /* So that the newest line has room below it. */
    .is-whole.has-line { --max-height: max(40dvh, 100dvh - 400px); }
    .nothing { padding-block: 8px; color: var(--color-parchment-a70); }
    app-journal-last-lines, app-journal-player-fear { grid-column: 1 / -1; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--journal-line); }
    /* A long one keeps its place and is read from its end, where the GM writes. */
    .is-newest { --picture-max-height: min(88px, 9.5cqh); display: flex; flex-direction: column-reverse; max-height: max(min(8rem, 40cqh - 52px), 40cqh - 110px); overflow: hidden auto; }
    /* A map has no space around it. */
    .is-map :is(app-journal-last-lines, app-journal-player-fear) { margin: 0; padding: 10px 16px; }
    /* In sight also below a map, which fills all there is. */
    app-save-problem { --control-min-h: 44px; position: sticky; z-index: 1; bottom: 12px; margin-top: 16px; }
    .is-map ~ app-save-problem { margin: 12px; }
    @container journal (max-width: 639px) {
      .picture:not(.is-whole) { width: calc(100% + 2 * var(--journal-pad)); max-width: none; margin: -16px calc(-1 * var(--journal-pad)) 16px; border-width: 0 0 1px; border-radius: 0; }
    }
  `,
  styleUrl: '../../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableView {
  readonly campaignId = input.required<number>();
  readonly contents = input.required<TableContents>();
  /** The pages this reader has, for the links. */
  readonly known = input.required<readonly { id: string }[]>();
  readonly canOpenSheets = input(true);
  /** On a map. */
  readonly canPoint = input(true);
  /** Off where the last lines and the Fear stand beside it. */
  readonly hasTonight = input(true);
  readonly go = output<JournalSpot>();

  protected readonly shown = inject(GameTable).shown;
  /** Below a map or a picture there is room for one. */
  protected readonly hasOnlyNewest = computed(() => isOnlyPicture(this.shown()?.kind ?? 'OTHER'));
  protected readonly lines = computed(() => this.contents().lines().slice(this.hasOnlyNewest() ? -1 : 0));
  /** One at most. Another page is built anew. */
  protected readonly pages = computed(() => {
    const page = this.contents().page();
    if (!page) return [];
    // The page draws a map itself.
    if (page.kind === 'MAP') return [{ ...page, toRead: page, ownPicture: undefined }];
    return [{ ...page, toRead: { ...page, picture: undefined }, ownPicture: page.picture }];
  });
}
