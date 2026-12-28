import { ChangeDetectionStrategy, Component, DestroyRef, booleanAttribute, computed, effect, inject, input, output, signal, untracked } from '@angular/core';

import { JournalTableNote } from '../../../../models/journal-api.model';
import { DeliberateTaps, SETTLE_MS } from '../../../../services/deliberate-taps.service';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { GameTable } from '../game-table.service';
import { TableLabel } from '../table-label/table-label';

/** Long enough to read it. */
const STOPPED_MS = 5000;

/** For the GM: what the players see on the table now, and the button that ends it. Not there while nothing is shown. */
@Component({
  selector: 'app-journal-table-strip',
  imports: [TableLabel],
  template: `
    @if (note(); as note) {
      <div class="strip" [class.is-line]="isLine()" [class.is-leaving]="isLeaving() && !hasStopped()">
        @if (hasStopped()) {
          <p class="stopped" aria-hidden="true"><span class="stopped__first">Off the table. </span>Everyone still has it.</p>
        } @else {
        <button type="button" class="open" [attr.aria-label]="'On the table: ' + note.title + '. Open it'" (click)="opened.emit(note.pageId)">
          <app-journal-table-label [campaignId]="campaignId()" [note]="note" [isLine]="isLine()" [problem]="problem()" />
        </button>
        <button type="button" class="btn btn--secondary stop" [attr.aria-label]="'Stop showing ' + note.title" [attr.aria-disabled]="table.isStopping() || null"
          (click)="stop($event)" (keydown)="ignoreHeldEnter($event)">Stop</button>
        }
      </div>
    }
    <p class="sr-only" role="status">{{ announcement() }}</p>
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
  /** Beside the tabs it says so itself, because the Journal, which has a line for that, may be out of sight. */
  protected readonly hasStopped = signal(false);
  private isStoppedHere = false;
  protected readonly problem = computed(() => {
    const problem = this.table.stopProblem();
    return problem ? { failed: 'Couldn’t stop', notKnown: 'No answer' }[problem] : undefined;
  });
  protected readonly announcement = computed(() => {
    if (this.hasStopped()) return 'Off the table. Everyone still has it.';
    const problem = this.table.stopProblem();
    return problem ? { failed: 'Couldn’t stop. It is still on the table.', notKnown: 'No answer. It isn’t known whether it is still on the table.' }[problem] : '';
  });
  private readonly isJustReplaced = this.taps.watch(() => this.table.shown()?.since);

  constructor() {
    let before: JournalTableNote | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const shown = this.table.shown();
      if (shown) {
        this.hasStopped.set(false);
        this.isStoppedHere = false;
      } else if (before) {
        const says = this.isStoppedHere && untracked(this.isLine);
        this.leaving.set(before);
        this.hasStopped.set(says);
        clearTimeout(timer);
        timer = setTimeout(() => {
          this.leaving.set(null);
          this.hasStopped.set(false);
        }, says ? STOPPED_MS : SETTLE_MS);
      }
      before = shown;
    });
    effect(() => {
      // “Everyone still has it” may not be true any more.
      this.table.lastAudiences();
      this.hasStopped.set(false);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }

  protected stop(event: MouseEvent): void {
    if (!this.taps.isMeant(event) || this.isJustReplaced(event)) return;
    this.isStoppedHere = true;
    this.stopped.emit();
  }
}
