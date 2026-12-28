import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { LoadablePictures } from '../../journal-pictures';
import { JournalSpot } from '../../journal-place';
import { GameTable } from '../game-table.service';
import { LastLines } from '../last-lines/last-lines';
import { PlayerFear } from '../player-fear/player-fear';
import { TableContents } from '../table-contents';

/** What goes on at the table, in a column beside what a player reads. */
@Component({
  selector: 'app-journal-table-rail',
  imports: [LastLines, PlayerFear],
  template: `
    @if (hasTable() && shown(); as note) {
      <section>
        <h2>On the table</h2>
        <button type="button" class="card" (click)="go.emit({ kind: 'table' })">
          @if (pictures.of(note); as picture) {
            <img [src]="pictures.url(picture, 'small')" alt="" (error)="pictures.drop(picture)" />
          }
          <span class="title">{{ note.title }}</span>
        </button>
      </section>
    }
    @if (hasTonight() && contents().lines().length > 0) {
      <section>
        <h2>Tonight</h2>
        <app-journal-last-lines [campaignId]="campaignId()" [lines]="contents().lines()" [pictures]="contents().pictures()" [pages]="known()" (go)="go.emit($event)" />
      </section>
    }
    @if (contents().fear(); as fear) {
      <section><app-journal-player-fear [fear]="fear" /></section>
    }
  `,
  styles: `
    :host { display: block; min-height: 0; padding: 18px 0 20px 20px; border-left: 1px solid var(--journal-line); overflow: hidden auto; scrollbar-width: thin; scrollbar-color: var(--color-accent-a30) transparent; }
    section + section { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--journal-line); }
    h2 { margin-bottom: 10px; font-size: 1.0625rem; }
    .card { display: block; width: 100%; min-height: 44px; border: 1px solid var(--color-accent-a75); border-radius: 5px; background: color-mix(in srgb, var(--color-text-darker) 40%, transparent); overflow: hidden; text-align: left; cursor: pointer; }
    .card:hover { border-color: var(--color-accent-bright); }
    img { display: block; width: 100%; height: 170px; object-fit: cover; object-position: 50% 20%; }
    .title { display: block; padding: 11px 14px; font-family: var(--font-display); font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'complementary', 'aria-label': 'The table' },
})
export class TableRail {
  readonly campaignId = input.required<number>();
  readonly contents = input.required<TableContents>();
  /** The pages this reader has, for the links. */
  readonly known = input.required<readonly { id: string }[]>();
  /** Off while the table itself is open. */
  readonly hasTable = input(true);
  /** Off while the running session, with all its lines, is open. */
  readonly hasTonight = input(true);
  readonly go = output<JournalSpot>();

  protected readonly shown = inject(GameTable).shown;
  protected readonly pictures = new LoadablePictures(this.campaignId);
}
