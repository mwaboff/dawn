import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { DeliberateTaps } from '../../../../services/deliberate-taps.service';
import { JOURNAL_TABLE_VIEW, campaignJournalPath } from '../../../../utils/campaign-routes.utils';
import { comingFrom } from '../../journal-link/journal-origin';
import { JournalLive } from '../../journal-live.service';
import { LiveText } from '../../session/live-text/live-text';
import { lineBeingWritten } from '../../session/read-along';
import { KnownTable } from '../known-table';
import { TableLabel } from '../table-label/table-label';

/**
 * What goes on at the table, on a character sheet: the page that is shown, and in its place the line that the GM
 * is writing live. It lies over the menu at the top of the app, so that it covers nothing of the sheet and nothing moves
 * when it comes: all of it until the player has opened it or put it away, then only the picture.
 *
 * The host provides a {@link JournalLive}, which it starts. No parent may have a `transform`: this is fixed to the window.
 */
@Component({
  selector: 'app-journal-table-bar',
  imports: [LiveText, RouterLink, TableLabel],
  templateUrl: './table-bar.html',
  styleUrl: './table-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableBar {
  readonly campaignId = input.required<number>();

  private readonly live = inject(JournalLive);
  private readonly taps = inject(DeliberateTaps);
  private readonly known = new KnownTable(this.campaignId);
  private readonly knownLine = new KnownTable(this.campaignId, 'line');
  private readonly written = lineBeingWritten(this.live.typedLine);

  protected readonly note = computed(() => this.live.status()?.table ?? null);
  /** Until the player has opened it or put it away. */
  protected readonly line = computed(() => {
    const line = this.written();
    return line && !this.knownLine.has(line.lineId) ? line : null;
  });
  protected readonly isSmall = computed(() => {
    const note = this.note();
    return this.line() === null && note !== null && this.known.has(note.since);
  });
  private readonly isJustReplaced = this.taps.watch(() => this.line()?.lineId ?? this.note()?.since);

  protected readonly fromSheet = comingFrom('Sheet');
  protected readonly path = computed(() => campaignJournalPath(this.campaignId()));
  /** A GM has the page itself, and no table to look at. */
  protected readonly place = computed(() => (this.live.status()?.role === 'GM' ? { page: this.note()?.pageId } : JOURNAL_TABLE_VIEW));

  /** Both are on the table's screen. */
  protected open(): void {
    const [line, note] = [this.line(), this.note()];
    if (line) this.knownLine.add(line.lineId);
    if (note) this.known.add(note.since);
  }

  /** @returns whether it did. Not with a tap that was meant for what was there before, such as the menu that was just closed */
  protected putAway(event: MouseEvent): boolean {
    if (!this.taps.isMeant(event) || this.isJustReplaced(event)) return false;
    const [line, note] = [this.line(), this.note()];
    if (line) this.knownLine.add(line.lineId);
    else if (note) this.known.add(note.since);
    return true;
  }
}
