import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, linkedSignal,
  output, signal, untracked, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, of } from 'rxjs';

import { DiceRollerService } from '../../../core/services/dice-roller.service';
import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { ScreenLayout } from '../../services/screen-layout.service';
import { fightName, fightStanding } from '../../utils/fight-name.utils';
import { EncounterRunView } from '../encounter-run/encounter-run-view';
import { Fights } from '../encounter-run/fights';
import { Popover } from '../popover/popover';
import { EncounterList } from './components/encounter-list/encounter-list';
import { PickedChoice } from './encounter-choice';
import { EncounterChoices } from './encounter-choices.service';

/**
 * One fight, with its name as the button that opens the list of all encounters. Without a fight, the list
 * itself. Changing fights never ends or resets the one left behind, and what was still being saved in it
 * goes on.
 *
 * The page provides a `FightList` and shows the fight that {@link opened} hands it:
 *
 * @example
 * <app-encounter-switcher [runId]="runId()" [editPath]="editPath" [newPath]="newPath" [listPath]="listPath" (opened)="runId.set($event.id)" />
 */
@Component({
  selector: 'app-encounter-switcher',
  templateUrl: './encounter-switcher.html',
  styleUrl: './encounter-switcher.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EncounterList, EncounterRunView, Popover],
  providers: [EncounterChoices],
  host: { '(document:focusin)': 'onFocusMoved($event)' },
})
export class EncounterSwitcher implements HoldsChanges {
  private readonly choices = inject(EncounterChoices);
  private readonly fights = inject(Fights);
  private readonly dice = inject(DiceRollerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  protected readonly isPhone = inject(ScreenLayout).isPhone;

  /** The fight on screen. */
  readonly runId = input.required<number | null>();
  readonly editPath = input.required<(encounterId: number) => string>();
  readonly newPath = input.required<string>();
  readonly listPath = input.required<string>();

  /** The GM wants this fight on screen. */
  readonly opened = output<EncounterRunResponse>();

  /** The fight on screen, or what the list knows of it until it has loaded. */
  private readonly run = computed(() => {
    const id = this.runId();
    return id === null ? null : (this.fights.get(id).run() ?? this.listed());
  });
  private readonly listed = computed(() => this.choices.fightList.all().find(({ id }) => id === this.runId()));
  readonly name = computed(() => {
    const run = this.run();
    if (run) return fightName(run);
    const id = this.runId();
    return id !== null && this.fights.get(id).loading() ? 'Loading…' : 'Choose an encounter';
  });
  readonly standing = computed(() => {
    const run = this.run();
    return run ? fightStanding(run) : '';
  });

  /** Another fight on screen closes the list. */
  readonly isListOpen = linkedSignal({ source: this.runId, computation: () => false });
  /** While the GM is asked about changes that could not be saved. */
  private readonly isAsking = signal(false);
  /** Polite live region text. */
  readonly announcement = signal('');

  private readonly view = viewChild(EncounterRunView);
  protected readonly nameButton = viewChild<ElementRef<HTMLElement>>('nameButton');
  private readonly top = viewChild.required<ElementRef<HTMLElement>>('top');

  constructor() {
    let shownId: number | null | undefined;
    effect(() => {
      const before = shownId;
      shownId = this.runId();
      if (before !== undefined && shownId !== null) this.startAtTop();
    });
    effect(() => {
      const id = this.runId();
      const shown = id === null ? null : this.fights.get(id).run();
      const listed = this.listed();
      if (id === null || !shown || !listed) return;
      // Another GM ended it or went on with it, and the list has heard of that first.
      const isBehind = listed.status !== shown.status || fightStanding(listed) !== fightStanding(shown);
      if (isBehind) untracked(() => this.fights.get(id).load());
    });
  }

  canLeave(): boolean | Promise<boolean> {
    return this.view()?.canLeave() ?? true;
  }

  /** The dice would lie over the list. */
  openList(): void {
    this.dice.close();
    this.isListOpen.set(true);
  }

  /** An answer that is still coming has to find the list, or a failure would go unseen. */
  closeList(): void {
    if (this.choices.busyId() === null && !this.isAsking()) this.isListOpen.set(false);
  }

  /** With a key, the GM can go from the list to something it covers, such as the rules beside the fight. */
  protected onFocusMoved({ target }: FocusEvent): void {
    if (!this.isListOpen() || !(target instanceof Element)) return;
    // A click on the name closes the list itself.
    const isOnName = this.nameButton()?.nativeElement.contains(target);
    if (!isOnName && !target.closest('[role="dialog"]')) this.closeList();
  }

  async onPicked({ choice, action }: PickedChoice): Promise<void> {
    const { run } = choice;
    if (action === 'start') await this.switchTo(this.choices.start(choice));
    if (!run) return;
    if (action === 'open') await this.switchTo(of(run));
    if (action === 'restart') this.changeInList(this.choices.restart(choice, run), `${choice.name} restarted.`);
    if (action === 'reopen') {
      const reopened$ = this.choices.reopen(choice, run);
      if (run.id === this.runId()) this.changeInList(reopened$, `${choice.name} reopened.`);
      else await this.switchTo(reopened$);
    }
  }

  /** Until the other fight is there, the GM stays with this one, and with what could not be saved in it. */
  private async switchTo(other$: Observable<EncounterRunResponse>): Promise<void> {
    const mayLeave = this.view()?.mayLeave() ?? true;
    this.isAsking.set(mayLeave !== true);
    const agreed = await mayLeave;
    this.isAsking.set(false);
    if (!agreed) return;

    const left = this.runId();
    const giveUp = mayLeave !== true && left !== null ? this.fights.get(left).giveUpFailedChangesLater() : undefined;
    other$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(other => {
      giveUp?.();
      this.isListOpen.set(false);
      this.opened.emit(other);
    });
  }

  onOtherFightOpened(other: EncounterRunResponse): void {
    void this.switchTo(of(other));
  }

  /** Puts the keyboard at the fight's name, unless the GM is somewhere else already. */
  focusName(): void {
    const isUnclaimed = !document.activeElement || document.activeElement === document.body;
    if (isUnclaimed) this.nameButton()?.nativeElement.focus({ preventScroll: true });
  }

  /** Changes a fight without going to it. If it is the one on screen, the list gives way to it. */
  private changeInList(change$: Observable<EncounterRunResponse>, done: string): void {
    this.announcement.set('');
    change$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ id }) => {
      this.announcement.set(done);
      if (id === this.runId()) this.isListOpen.set(false);
    });
  }

  private startAtTop(): void {
    afterNextRender(() => {
      this.focusName();
      this.top().nativeElement.scrollIntoView?.({ block: 'nearest' });
    }, { injector: this.injector });
  }
}
