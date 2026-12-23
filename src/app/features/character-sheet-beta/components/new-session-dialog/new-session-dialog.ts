import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ModalShell } from '../../../../shared/components/modal-shell/modal-shell';
import { readyPrayerDiceCount } from '../../../character-sheet/utils/prayer-dice.utils';
import { PrayerDie } from '../../../create-character/models/character-sheet-api.model';
import { SinglePress } from '../../directives/single-press.directive';
import { BreakResult } from '../../models/card-action.model';
import { BreakSummary } from '../break-summary/break-summary';

/** The dialog keeps what it showed when it opened, because the sheet changes before the save is done. */
export interface NewSession {
  readonly changes: BreakResult;
  /** The dice on the sheet. Null for a character who rolls none. */
  readonly prayerDice: readonly PrayerDie[] | null;
  readonly status: 'asking' | 'saving' | 'failed';
}

export interface NewSessionChoice {
  readonly rollPrayerDice: boolean;
}

/** Shows what a new session changes on the sheet, and asks before changing it. */
@Component({
  selector: 'app-new-session-dialog',
  imports: [BreakSummary, ModalShell],
  templateUrl: './new-session-dialog.html',
  styleUrl: './new-session-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  hostDirectives: [SinglePress],
})
export class NewSessionDialog {
  readonly session = input.required<NewSession>();

  readonly confirmed = output<NewSessionChoice>();
  readonly cancelled = output<void>();

  private readonly intro = viewChild.required<ElementRef<HTMLElement>>('intro');

  protected readonly rollsPrayerDice = signal(true);
  protected readonly saving = computed(() => this.session().status === 'saving');
  protected readonly unspentDice = computed(() => readyPrayerDiceCount(this.session().prayerDice ?? []));
  protected readonly changesNothing = computed(() => {
    const { changes, prayerDice } = this.session();
    return changes.summary.length === 0 && (prayerDice === null || !this.rollsPrayerDice());
  });

  constructor() {
    // The dialog would focus its first control, past the text that says what is about to change.
    afterNextRender(() => this.intro().nativeElement.focus());
  }

  protected confirm(): void {
    if (this.saving()) return;
    this.confirmed.emit({ rollPrayerDice: this.session().prayerDice !== null && this.rollsPrayerDice() });
  }

  protected cancel(): void {
    if (!this.saving()) this.cancelled.emit();
  }
}
