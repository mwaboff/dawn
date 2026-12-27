import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { SaveProblem } from '../../../save-problem/save-problem';
import { LoadablePictures } from '../../journal-pictures';
import { JournalSpot } from '../../journal-place';
import { PageView } from '../../page-view/page-view';
import { GameTable } from '../game-table.service';
import { LastLines } from '../last-lines/last-lines';
import { PlayerFear } from '../player-fear/player-fear';
import { TableContents } from '../table-contents';

/** What everyone at the table looks at. It follows the GM: another page takes the place of this one. */
@Component({
  selector: 'app-journal-table-view',
  imports: [LastLines, PageView, PlayerFear, SaveProblem],
  template: `
    <p class="sr-only" role="status">{{ shown() ? 'On the table: ' + shown()!.title : 'Nothing is on the table.' }}</p>
    @for (page of pages(); track page.id) {
      @if (pictures.of(page); as picture) {
        <img class="picture" [class.is-whole]="page.kind === 'PICTURE' || page.kind === 'MAP'" [src]="pictures.url(picture)" [width]="picture.width" [height]="picture.height" [alt]="page.title" (error)="pictures.drop(picture)" />
      }
      <app-journal-page-view [campaignId]="campaignId()" [page]="page.withoutPicture" [pages]="known()" [canOpenSheets]="canOpenSheets()" (go)="go.emit($event)" />
    }
    @if (!shown()) {
      <p class="nothing" aria-hidden="true">Nothing is on the table.</p>
    } @else if (contents().isLoading()) {
      <p class="journal-loading" role="status">Loading</p>
    }
    @if (hasTonight()) {
      @if (contents().lines().length > 0) {
        <app-journal-last-lines [campaignId]="campaignId()" [lines]="contents().lines()" [pages]="known()" (go)="go.emit($event)" />
      }
      @if (contents().fear(); as fear) {
        <app-journal-player-fear [fear]="fear" />
      }
    }
    @if (contents().hasFailed()) {
      <app-save-problem message="Couldn’t load the table." retryLabel="Try again to load the table" (retry)="contents().load()" />
    }
  `,
  styles: `
    .picture { display: block; width: 100%; height: auto; max-height: 54dvh; margin-bottom: 18px; object-fit: cover; object-position: 50% 20%; border: 1px solid var(--color-accent-a30); border-radius: 4px; }
    .picture.is-whole { max-height: 72dvh; object-fit: contain; background: var(--color-bg-darker); }
    .nothing { padding-block: 8px; color: var(--color-parchment-a70); }
    app-journal-last-lines, app-journal-player-fear { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--journal-line); }
    app-save-problem { --control-min-h: 44px; margin-top: 16px; }
    @container journal (max-width: 639px) {
      .picture { width: calc(100% + 2 * var(--journal-pad)); max-width: none; margin: -16px calc(-1 * var(--journal-pad)) 16px; border-width: 0 0 1px; border-radius: 0; }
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
  /** Off where the last lines and the Fear stand beside it. */
  readonly hasTonight = input(true);
  readonly go = output<JournalSpot>();

  protected readonly shown = inject(GameTable).shown;
  protected readonly pictures = new LoadablePictures(this.campaignId);
  /** One at most. Another page is built anew. */
  protected readonly pages = computed(() => {
    const page = this.contents().page();
    return page ? [{ ...page, withoutPicture: { ...page, picture: undefined } }] : [];
  });
}
