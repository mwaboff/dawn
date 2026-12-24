import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output } from '@angular/core';

import { DiceRollerService } from '../../../../core/services/dice-roller.service';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { SaveProblem } from '../../../../shared/components/save-problem/save-problem';
import { losingChangesText } from '../../../../shared/services/unsaved-changes.service';

/** Names the values of a character sheet that could not be saved, and asks before the player leaves them. */
@Component({
  selector: 'app-unsaved-edits',
  templateUrl: './unsaved-edits.html',
  styleUrl: './unsaved-edits.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfirmDialog, SaveProblem],
  host: { tabindex: '-1', '[class.has-line]': 'failed() || notice()' },
})
export class UnsavedEdits {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly dice = inject(DiceRollerService);

  /** Such as "HP, Notes". Empty when nothing failed. */
  readonly failed = input.required<string>();
  readonly isLeaving = input(false);
  /** Something else to tell, which trying again can't help. The beta layout has its own place for that. */
  readonly notice = input<string | null>(null);

  readonly retry = output<void>();
  readonly dismissed = output<void>();
  readonly answered = output<boolean>();

  protected readonly question = computed(() => losingChangesText(this.failed()));

  protected onRetry(): void {
    // The button goes away while the values are saved, and the focus would go with it.
    this.host.nativeElement.focus();
    this.retry.emit();
  }
}
