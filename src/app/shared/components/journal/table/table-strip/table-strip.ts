import { ChangeDetectionStrategy, Component, DestroyRef, booleanAttribute, computed, effect, inject, input, output, signal } from '@angular/core';

import { JournalTableNote } from '../../../../models/journal-api.model';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { DeliberateTaps, SETTLE_MS } from '../../audience/deliberate-taps';
import { GameTable } from '../game-table.service';
import { TableLabel } from '../table-label/table-label';

/** For the GM: what the players see on the table now, and the button that ends it. Not there while nothing is shown. */
@Component({
  selector: 'app-journal-table-strip',
  imports: [TableLabel],
  template: `
    @if (note(); as note) {
      <div class="strip" [class.is-line]="isLine()" [class.is-leaving]="isLeaving()">
        <button type="button" class="open" [attr.aria-label]="'On the table: ' + note.title + '. Open it'" (click)="opened.emit(note.pageId)">
          <app-journal-table-label [campaignId]="campaignId()" [note]="note" [isLine]="isLine()" [problem]="table.hasStopFailed() ? 'Couldn’t stop' : undefined" />
        </button>
        <button type="button" class="btn btn--secondary stop" [attr.aria-label]="'Stop showing ' + note.title" [attr.aria-disabled]="table.isStopping() || null"
          (click)="stop($event)" (keydown)="ignoreHeldEnter($event)">Stop</button>
      </div>
    }
    <p class="sr-only" role="status">{{ table.hasStopFailed() ? 'Couldn’t stop. It is still on the table.' : '' }}</p>
  `,
  styleUrl: './table-strip.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-empty]': 'note() === null' },
})
export class TableStrip {
  protected readonly table = inject(GameTable);
  private readonly taps = inject(DeliberateTaps);

  readonly campaignId = input.required<number>();
  /** In a row with other things, on one line. */
  readonly isLine = input(false, { transform: booleanAttribute });
  /** The page that the GM wants to see. */
  readonly opened = output<string>();
  readonly stopped = output<void>();

  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  /** What has just gone. Its place stays for a moment, so that nothing comes under the finger that was on "Stop". */
  private readonly leaving = signal<JournalTableNote | null>(null);
  protected readonly note = computed(() => this.table.shown() ?? this.leaving());
  protected readonly isLeaving = computed(() => this.table.shown() === null);
  private readonly isJustReplaced = this.taps.watch(() => this.table.shown()?.since);

  constructor() {
    let before: JournalTableNote | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const shown = this.table.shown();
      if (!shown && before) {
        this.leaving.set(before);
        timer = setTimeout(() => this.leaving.set(null), SETTLE_MS);
      }
      before = shown;
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }

  protected stop(event: MouseEvent): void {
    if (!this.taps.isHasty(event) && !this.isJustReplaced(event)) this.stopped.emit();
  }
}
