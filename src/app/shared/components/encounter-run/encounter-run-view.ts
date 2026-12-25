import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';

import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { AuthService } from '../../../core/services/auth.service';
import { DiceRollerService } from '../../../core/services/dice-roller.service';
import { SignOut } from '../../../core/services/sign-out.service';
import { EncounterRunResponse } from '../../models/encounter-run-api.model';
import { CardSkeleton } from '../card-skeleton/card-skeleton';
import { CardError } from '../card-error/card-error';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { SaveProblem } from '../save-problem/save-problem';
import { RunAdd } from './components/run-add/run-add';
import { RunFoot } from './components/run-foot/run-foot';
import { RunRoster } from './components/run-roster/run-roster';
import { RunRosterProblems } from './components/run-roster-problems/run-roster-problems';
import { RunStage } from './components/run-stage/run-stage';
import { RunTurn } from './components/run-turn/run-turn';
import { ignoreHeldEnter } from '../../utils/double-click.utils';
import { focusAfterRender } from '../../utils/focus.utils';
import { fightName } from '../../utils/fight-name.utils';
import { onPageReturn } from '../../utils/page-return.utils';
import { EscapeStack } from '../../services/escape-stack.service';
import { ScreenLayout } from '../../services/screen-layout.service';
import { losingChangesText } from '../../services/unsaved-changes.service';
import { RESTART_CONSEQUENCES } from './fight-refusals';
import { FIGHT_FEAR } from './fight-fear';
import { Fights } from './fights';
import { OpenId, ShownFight } from './shown-fight';

/** Asked before something that loses what the GM entered. */
interface Question {
  readonly title: string;
  /** Read while it shows, because another change can still fail then. */
  readonly message: () => string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly answer: (yes: boolean) => void;
}

/**
 * The screen a GM actually fights an encounter on: the roster with everyone's marks, and beside it the stat
 * block the GM is reading. What the host puts inside the tag, such as the fight's name, comes first in the
 * header. It shows from the start, also while the fight loads and when that fails.
 *
 * {@link Fights} holds the fight: `FightState` loads it and saves every change. {@link ShownFight} is what
 * the roster and the stat block see of it.
 *
 * It fills the height its host gives it, and then scrolls inside. Without one it grows, and the stat block
 * stays beside the roster while the page scrolls.
 *
 * Campaign-free by construction -- no `GmScreenContext`, no `ActivatedRoute` reads here.
 * `EncounterSwitcher` hosts it, for the GM screen and the `/encounters/:id/run` page. A fight that has ended stays on screen,
 * where it can be read and reopened, until the GM leaves it.
 */
@Component({
  selector: 'app-encounter-run-view',
  templateUrl: './encounter-run-view.html',
  styleUrl: './encounter-run-view.css',
  imports: [CardSkeleton, CardError, ConfirmDialog, SaveProblem, RunAdd, RunFoot, RunRoster, RunRosterProblems, RunStage, RunTurn],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EncounterRunView implements HoldsChanges {
  private readonly fights = inject(Fights);
  private readonly authService = inject(AuthService);
  private readonly signOut = inject(SignOut);
  private readonly injector = inject(Injector);
  private isDestroyed = false;

  /**
   * One view shows one fight. A host that can switch has to build it anew for each fight, with
   * `@for (id of [runId]; track id)`, so that no question or message carries over to the next one.
   */
  readonly runId = input.required<number>();
  /** The GM wants another fight of the same encounter instead of this one. */
  readonly otherFightOpened = output<EncounterRunResponse>();

  readonly fight = computed(() => this.fights.get(this.runId()));
  readonly run = computed(() => this.fight().run());
  private readonly fear = inject(FIGHT_FEAR, { optional: true });
  readonly shown = new ShownFight(this.fight, this.fear);
  /** On a small screen the stat block takes the place of the roster while the GM reads it. */
  readonly isReading = signal(false);

  readonly question = signal<Question | null>(null);
  /** The button of the window for reinforcements, while that is open. */
  readonly addOrigin = signal<HTMLElement | null>(null);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly header = viewChild<ElementRef<HTMLElement>>('header');
  /** One "Try again" for everything, as soon as the one beside a single value is not enough. */
  readonly canRetryAll = computed(() => !this.shown.isReadonly() && this.shown.notSavedCount() > 1);
  /** That button makes a long name shorter, but not the header, or the roster would get higher and move. */
  readonly keptHeight = computed(() => (this.canRetryAll() ? untracked(this.header)?.nativeElement.getBoundingClientRect().height ?? null : null));
  private readonly messages = viewChild<ElementRef<HTMLElement>>('messages');
  private readonly foot = viewChild(RunFoot);
  private readonly roster = viewChild(RunRoster);
  private readonly stage = viewChild(RunStage);
  private readonly stageElement = viewChild(RunStage, { read: ElementRef });
  private readonly escapeStack = inject(EscapeStack);
  private readonly dice = inject(DiceRollerService);
  protected readonly screen = inject(ScreenLayout);
  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  private leaveStack?: () => void;

  constructor() {
    effect(() => {
      const fight = this.fight();
      fight.payments.counter = this.fear;
      untracked(() => fight.load());
    });
    onPageReturn(() => {
      if (this.run()) this.fight().load();
    });
    effect(() => {
      const fight = this.fight();
      // Any of these can take the message away that has the keyboard focus, by a button in it or by itself.
      [fight.notice, fight.earlierText, fight.endCalledOff, fight.signedOut, fight.outOfDate, fight.unconfirmed].forEach(changed => changed());
      if (this.messages()?.nativeElement.contains(document.activeElement)) untracked(() => this.keepFocus());
    });
    // A fight that has ended takes nobody any more.
    effect(() => {
      if (this.shown.isReadonly()) this.addOrigin.set(null);
    });
    // The button that removed an adversary goes with its stat block.
    let count = 0;
    effect(() => {
      const now = this.run()?.adversaries.length ?? 0;
      if (now < count) untracked(() => this.keepFocus());
      count = now;
    });
    // Nobody is left to answer, so whatever was asked doesn't happen.
    inject(DestroyRef).onDestroy(() => {
      this.isDestroyed = true;
      this.leaveStack?.();
      this.question()?.answer(false);
      untracked(this.fight).earlierText.set('');
    });
  }

  canLeave(): boolean | Promise<boolean> {
    const answer = this.mayLeave();
    if (typeof answer === 'boolean') return answer;
    return answer.then(yes => {
      if (yes) this.fight().giveUpFailedChanges();
      return yes;
    });
  }

  /**
   * Asks the same as {@link canLeave}, but gives nothing up yet, for a host that may not get to leave.
   *
   * Changes that are only waiting are still saved after the GM has left. After signing out, failed
   * ones are kept for when the GM signs in again, and there is nothing here to stay for.
   */
  mayLeave(): boolean | Promise<boolean> {
    return !this.authService.user() || this.canLoseFailedChanges('Leave without saving?', 'Leave');
  }

  readonly mayEnd = () => {
    const answer = this.canLoseFailedChanges('End this fight without saving?', 'End fight');
    if (typeof answer === 'boolean') return answer;
    return answer.then(yes => {
      if (!yes && (this.isDestroyed || this.signOut.isUnderway())) this.fight().endCalledOff.set(true);
      return yes;
    });
  };

  onLoadAgain(): void {
    this.fight().load();
    focusAfterRender(() => this.header(), this.injector);
  }

  async onRestart(): Promise<void> {
    const yes = await this.ask({
      title: `Restart ${fightName(this.run() ?? {})}?`,
      message: () => RESTART_CONSEQUENCES,
      confirmLabel: 'Restart',
      cancelLabel: 'Cancel',
    });
    if (!yes) return;
    // The button goes with its message.
    this.header()?.nativeElement.focus();
    this.foot()?.restart();
  }

  onRetryAll(): void {
    this.shown.retryAll();
    // The button goes while it saves.
    this.header()?.nativeElement.focus();
  }

  onAnswered(yes: boolean): void {
    const question = this.question();
    this.question.set(null);
    question?.answer(yes);
  }

  onAddPressed(button: HTMLElement): void {
    if (this.addOrigin()) {
      this.closeAdd();
      return;
    }
    this.fight().newestId = null;
    // The button is under the roster, which a phone goes on showing.
    this.isReading.set(false);
    this.addOrigin.set(button);
  }

  /**
   * Opens the newest of those that have joined by now. One that arrives later only shows in the roster: the
   * GM may be marking the open stat block by then.
   *
   * @param clicked what was clicked beside the window, if that closed it. A click in the fight leaves
   *   everything where it is, because the next one is likely to follow in the same place.
   */
  closeAdd(clicked?: EventTarget | void): void {
    this.addOrigin.set(null);
    const id = this.fight().newestId;
    if (id === null || (clicked instanceof Node && this.host.contains(clicked))) return;
    this.shown.open(id);
    afterNextRender(() => this.roster()?.revealOpen(), { injector: this.injector });
  }

  onOpened(id: OpenId): void {
    this.shown.open(id);
    this.isReading.set(true);
    // The tray of a phone would lie over the stat block.
    if (this.screen.isPhone()) this.dice.close();
    this.leaveStack?.();
    this.leaveStack = this.escapeStack.add(() => this.backToRoster(), () => this.isCoveringRoster());
    afterNextRender(() => {
      if (!this.roster()?.isInSight()) this.stage()?.focusBack();
    }, { injector: this.injector });
  }

  backToRoster(): void {
    this.isReading.set(false);
    afterNextRender(() => this.roster()?.focusOpen(), { injector: this.injector });
  }

  /** Only then is there a stat block to close: where the roster stays beside it, or out of reach, there isn't. */
  private isCoveringRoster(): boolean {
    const stage: HTMLElement | undefined = this.stageElement()?.nativeElement;
    return this.isReading() && !!stage && !stage.closest('[inert]') && !this.roster()?.isInSight();
  }

  /** Goes on where the GM is reading, unless the focused message is still there. */
  private keepFocus(): void {
    afterNextRender(() => {
      if (document.activeElement !== document.body) return;
      if (this.roster()?.isInSight()) this.roster()?.focusOpen();
      else this.stage()?.focusBack();
      // A fight without anyone in it.
      if (document.activeElement === document.body) this.foot()?.focusAdd();
      if (document.activeElement === document.body) this.header()?.nativeElement.focus();
    }, { injector: this.injector });
  }

  private canLoseFailedChanges(title: string, confirmLabel: string): boolean | Promise<boolean> {
    if (!this.fight().hasFailedChanges()) return true;
    return this.ask({ title, message: () => losingChangesText(this.fight().failedText()), confirmLabel, cancelLabel: 'Stay' });
  }

  private ask(question: Omit<Question, 'answer'>): Promise<boolean> {
    this.question()?.answer(false);
    // Signing out has a question of its own.
    if (this.isDestroyed || this.signOut.isUnderway()) return Promise.resolve(false);
    return new Promise(answer => this.question.set({ ...question, answer }));
  }
}
