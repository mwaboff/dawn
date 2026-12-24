import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';

import { CampaignFights } from '../campaign-fights.service';
import { GmNotes } from '../gm-notes.service';
import { EncounterBuilderPanel } from '../panels/encounter-builder-panel/encounter-builder-panel';
import { GmNotesPanel } from '../panels/gm-notes-panel/gm-notes-panel';
import { STAGE_TABS, StageTabId, StageTabMark, StageTabMarks } from './stage-tab.model';
import { StageTabs } from './stage-tabs/stage-tabs';

/**
 * The large area of the GM screen, one tab at a time. A tab loads when it is first opened. After that it
 * stays on the page, out of sight, with everything typed in it and its place.
 */
@Component({
  selector: 'app-table-stage',
  templateUrl: './table-stage.html',
  styleUrl: './table-stage.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EncounterBuilderPanel, GmNotesPanel, StageTabs],
})
export class TableStage {
  private readonly fights = inject(CampaignFights);
  private readonly notes = inject(GmNotes);
  protected readonly tabs = STAGE_TABS;

  readonly active = signal<StageTabId>(STAGE_TABS[0].id);
  /** What the GM has to know about a tab that may be out of sight. */
  protected readonly marks = computed<StageTabMarks>(() => {
    const count = this.fights.inProgress().length;
    const isNotesProblem = ['failed', 'changed'].includes(this.notes.status()) || this.notes.tooLongBy() > 0;
    return {
      notes: markOf('', isNotesProblem),
      fight: markOf(count > 0 ? `${count} in progress` : '', this.fights.hasFailedMarks()),
    };
  });
  /** Tabs that have been opened. Notes don't wait for that, because their panel takes in what another GM writes. */
  protected readonly opened = linkedSignal<StageTabId, ReadonlySet<StageTabId>>({
    source: this.active,
    computation: (active, previous) => new Set([...(previous?.value ?? []), active]),
  });
}

function markOf(state: string, isProblem: boolean): StageTabMark | undefined {
  const text = [state, isProblem ? 'not saved' : ''].filter(Boolean).join(', ');
  return text ? { text, isProblem } : undefined;
}
