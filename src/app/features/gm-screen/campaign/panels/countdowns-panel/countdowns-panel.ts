import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { SaveProblem } from '../../../../../shared/components/save-problem/save-problem';
import { COUNTDOWN_LOOP_OPTIONS, COUNTDOWN_TYPE_OPTIONS } from '../../../../../shared/models/countdown-api.model';
import { CampaignCountdowns } from '../../campaign-countdowns.service';
import { GmScreenContext } from '../../gm-screen-context.service';
import { CountdownHelp } from './components/countdown-help/countdown-help';
import { CountdownRow } from './components/countdown-row/countdown-row';

/**
 * The campaign's countdown tracker.
 *
 * Owns the add form. {@link CampaignCountdowns} holds the list and saves it, a single countdown's
 * controls live in {@link CountdownRow} and the rules reference in {@link CountdownHelp}.
 */
@Component({
  selector: 'app-countdowns-panel',
  templateUrl: './countdowns-panel.html',
  styleUrl: './countdowns-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CountdownRow, CountdownHelp, SaveProblem],
})
export class CountdownsPanel {
  protected readonly tracker = inject(CampaignCountdowns);
  private readonly context = inject(GmScreenContext);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);

  readonly typeOptions = COUNTDOWN_TYPE_OPTIONS;
  readonly loopOptions = COUNTDOWN_LOOP_OPTIONS;

  readonly countdowns = this.tracker.countdowns;
  readonly loading = this.tracker.loading;
  readonly loadFailed = this.tracker.loadFailed;
  readonly failures = this.tracker.failures;

  readonly adding = signal(false);
  readonly addFailed = signal(false);
  readonly addFormOpen = signal(false);
  readonly pendingDeleteId = signal<number | null>(null);

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(200)]],
    type: ['STANDARD' as const, [Validators.required]],
    loopBehavior: ['NONE' as const, [Validators.required]],
    startingValue: [4, [Validators.required, Validators.min(1), Validators.max(99)]],
  });

  toggleAddForm(): void {
    this.addFormOpen.update(open => !open);
  }

  onDeleteRequested(id: number): void {
    this.pendingDeleteId.set(id);
  }

  onDeleteCancelled(): void {
    this.pendingDeleteId.set(null);
  }

  onDeleteConfirmed(id: number): void {
    this.pendingDeleteId.set(null);
    this.tracker.remove(id);
  }

  onSubmit(): void {
    const campaignId = this.context.campaignId();
    if (this.form.invalid || this.adding() || campaignId === null) return;

    this.adding.set(true);
    this.addFailed.set(false);
    this.tracker
      .add({ campaignId, ...this.form.getRawValue() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.form.reset({ name: '', type: 'STANDARD', loopBehavior: 'NONE', startingValue: 4 });
          this.addFormOpen.set(false);
          this.adding.set(false);
        },
        error: () => {
          this.adding.set(false);
          this.addFailed.set(true);
          // Without an answer, it may have been added after all.
          this.tracker.reload();
        },
      });
  }
}
