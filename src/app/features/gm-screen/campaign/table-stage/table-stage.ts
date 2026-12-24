import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, computed, effect, inject, linkedSignal, output, signal, untracked, viewChild,
  viewChildren,
} from '@angular/core';

import { LastFight } from '../../../../shared/services/last-fight.service';
import { isLookUpKey } from '../../components/rules-reference/is-look-up-key';
import { RulesReference } from '../../components/rules-reference/rules-reference';
import { CampaignFights } from '../campaign-fights.service';
import { GmNotes } from '../gm-notes.service';
import { GmScreenContext } from '../gm-screen-context.service';
import { EncounterBuilderPanel } from '../panels/encounter-builder-panel/encounter-builder-panel';
import { GmNotesPanel } from '../panels/gm-notes-panel/gm-notes-panel';
import { RulesLookUp } from './rules-look-up';
import { STAGE_TABS, StageTabId, StageTabMark, StageTabMarks } from './stage-tab.model';
import { StageTabs } from './stage-tabs/stage-tabs';
import { createTabOrder } from './tab-order';

/**
 * The large area of the GM screen, one tab at a time. A tab loads when it is first opened. After that it
 * stays on the page, out of sight, with everything typed in it and its place.
 *
 * The rules are a tab, and also open beside the other tabs, which make room for them. Nothing that the GM is
 * working on is covered or built anew for that. See `RulesLookUp`.
 */
@Component({
  selector: 'app-table-stage',
  templateUrl: './table-stage.html',
  styleUrl: './table-stage.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EncounterBuilderPanel, GmNotesPanel, RulesReference, StageTabs],
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class TableStage implements OnInit {
  private readonly lastFight = inject(LastFight);
  private readonly context = inject(GmScreenContext);
  private readonly fights = inject(CampaignFights);
  private readonly notes = inject(GmNotes);

  /** The rules were asked for. Comes before they are shown, for whatever covers them to make way. */
  readonly lookingUp = output<void>();

  protected readonly order = createTabOrder({ tabs: STAGE_TABS, name: 'gm-tabs', isBrowser: isPlatformBrowser(inject(PLATFORM_ID)) });

  readonly active = signal<StageTabId>(this.order.opensOn());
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

  private readonly rulesTab = viewChild<RulesReference>('rulesTab');
  private readonly rulesBeside = viewChildren<RulesReference>('rulesBeside');
  protected readonly rules = new RulesLookUp({ active: this.active, opened: this.opened, rulesTab: this.rulesTab, rulesBeside: this.rulesBeside });

  constructor() {
    // The page opens again on the tab the GM was on last.
    effect(() => {
      const tab = this.active();
      untracked(() => this.order.use(tab));
    });
  }

  ngOnInit(): void {
    // The fight buttons of the builder and of the lists of encounters lead here.
    const campaignId = this.context.campaignId();
    if (campaignId !== null && this.lastFight.requested(campaignId) !== null) this.active.set('fight');
  }

  lookUp(): void {
    this.lookingUp.emit();
    this.rules.lookUp();
  }

  openTopic(topicId: string): void {
    this.lookingUp.emit();
    this.rules.openTopic(topicId);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!isLookUpKey(event)) return;
    event.preventDefault();
    this.lookUp();
  }
}

function markOf(state: string, isProblem: boolean): StageTabMark | undefined {
  const text = [state, isProblem ? 'not saved' : ''].filter(Boolean).join(', ');
  return text ? { text, isProblem } : undefined;
}
