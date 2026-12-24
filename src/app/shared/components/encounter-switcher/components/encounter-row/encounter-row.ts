import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { tierRangeLabel } from '../../../../utils/encounter-tier.utils';
import { fightStanding } from '../../../../utils/fight-name.utils';
import { focusAfterRender } from '../../../../utils/focus.utils';
import { readServerTime } from '../../../../utils/server-time.utils';
import { RESTART_CONSEQUENCES } from '../../../encounter-run/fight-refusals';
import { Fights } from '../../../encounter-run/fights';
import { ChoiceAction, EncounterChoice } from '../../encounter-choice';

const MAIN_ACTIONS = {
  inProgress: { action: 'open', label: 'Open' },
  ready: { action: 'start', label: 'Start' },
  finished: { action: 'reopen', label: 'Reopen' },
} as const;
const UNDERWAY_TEXT = { ending: 'Ending…', reopening: 'Reopening…', restarting: 'Restarting…' };

/** One encounter of the switcher: how it stands, and what the GM can do with it. */
@Component({
  selector: 'app-encounter-row',
  templateUrl: './encounter-row.html',
  styleUrl: './encounter-row.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: { '[class.is-on-screen]': 'isOnScreen()' },
})
export class EncounterRow {
  private readonly fights = inject(Fights);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly choice = input.required<EncounterChoice>();
  /** Its fight is the one on screen. */
  readonly isOnScreen = input(false);
  /** This row waits for an answer. */
  readonly isBusy = input(false);
  /** Some row does. */
  readonly disabled = input(false);
  readonly editPath = input.required<(encounterId: number) => string>();

  readonly acted = output<ChoiceAction>();

  readonly restartConsequences = RESTART_CONSEQUENCES;

  /** While the GM is asked whether to restart it. */
  readonly isAsking = signal(false);

  private readonly fight = computed(() => {
    const { run } = this.choice();
    return run && this.fights.get(run.id);
  });
  readonly hasFailedChanges = computed(() => (this.fight()?.failedLabels().size ?? 0) > 0);
  readonly main = computed(() => MAIN_ACTIONS[this.choice().state]);
  readonly mainLabel = computed(() => {
    const { action, label } = this.main();
    if (!this.isBusy() || action === 'open') return label;
    return this.fight()?.underway() ? 'Reopening…' : 'Starting…';
  });
  readonly isEmpty = computed(() => this.choice().state === 'ready' && this.choice().own?.adversaries.length === 0);

  readonly status = computed(() => {
    const { state, run, own } = this.choice();
    const underway = this.fight()?.underway();
    if (underway) return UNDERWAY_TEXT[underway];
    if (state === 'inProgress' && run) return fightStanding(run);
    if (state === 'finished' && run) return `Ended ${shortDate(run.endedAt)}, ${fightStanding(run)}`;
    if (!own || this.isEmpty()) return 'No adversaries yet';
    // Without a number of players there is no budget to compare with.
    if (own.partySize == null) return `${own.spentBattlePoints} points, ${tierRangeLabel(own).toLowerCase()}`;
    return `${own.spentBattlePoints} of ${own.suggestedBattlePoints} points, ${tierRangeLabel(own).toLowerCase()}`;
  });
  /** A fight keeps its own copy of the adversaries, so an edit doesn't show in it. */
  readonly isEditedSince = computed(() => {
    const { state, run, own } = this.choice();
    return state === 'inProgress' && !!run && !!own && own.lastModifiedAt > run.startedAt;
  });

  private readonly mainButton = viewChild<ElementRef<HTMLElement>>('mainButton');
  private readonly restartButton = viewChild<ElementRef<HTMLElement>>('restartButton');
  private readonly cancelButton = viewChild<ElementRef<HTMLElement>>('cancelButton');

  hasFocus(): boolean {
    return this.host.nativeElement.contains(document.activeElement);
  }

  focus(): void {
    (this.mainButton() ?? this.restartButton())?.nativeElement.focus();
  }

  scrollIntoView(): void {
    this.host.nativeElement.scrollIntoView?.({ block: 'nearest' });
  }

  ask(): void {
    this.isAsking.set(true);
    focusAfterRender(() => this.cancelButton(), this.injector);
  }

  cancel(): void {
    this.isAsking.set(false);
    focusAfterRender(() => this.restartButton(), this.injector);
  }

  restart(): void {
    this.isAsking.set(false);
    this.acted.emit('restart');
  }
}

/** Such as "December 23", the day it was for the GM. */
function shortDate(time: string | undefined): string {
  return time ? readServerTime(time).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : '';
}
