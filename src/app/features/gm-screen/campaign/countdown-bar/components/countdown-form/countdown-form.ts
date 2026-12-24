import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import {
  COUNTDOWN_LOOP_OPTIONS,
  COUNTDOWN_TYPE_OPTIONS,
  CountdownLoop,
  CountdownResponse,
  CountdownType,
} from '../../../../../../shared/models/countdown-api.model';
import { CampaignCountdowns } from '../../../campaign-countdowns.service';
import { GmScreenContext } from '../../../gm-screen-context.service';
import { CountdownHelp } from '../countdown-help/countdown-help';

/** Adds a countdown, or edits one. What was typed stays until it is saved. */
@Component({
  selector: 'app-countdown-form',
  templateUrl: './countdown-form.html',
  styleUrl: './countdown-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, CountdownHelp],
})
export class CountdownForm implements OnInit {
  private readonly tracker = inject(CampaignCountdowns);
  private readonly context = inject(GmScreenContext);
  private readonly destroyRef = inject(DestroyRef);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The one to edit. Without it, the form adds a new one. */
  readonly countdown = input<CountdownResponse>();

  readonly saved = output<void>();
  readonly cancelled = output<void>();

  readonly typeOptions = COUNTDOWN_TYPE_OPTIONS;
  readonly loopOptions = COUNTDOWN_LOOP_OPTIONS;
  readonly saving = signal(false);
  readonly failed = signal(false);

  readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)]],
    startingValue: [4, [Validators.required, Validators.min(1), Validators.max(99)]],
    type: ['STANDARD' as CountdownType],
    loopBehavior: ['NONE' as CountdownLoop],
    note: ['', [Validators.maxLength(2000)]],
  });

  ngOnInit(): void {
    const countdown = this.countdown();
    if (!countdown) return;
    const { name, startingValue, type, loopBehavior, note } = countdown;
    // One that has run out stands at 0, which the server doesn't take for a start.
    this.form.setValue({ name, startingValue: Math.max(1, startingValue), type, loopBehavior, note: note ?? '' });
  }

  showsError(field: 'name' | 'startingValue'): boolean {
    const { touched, invalid } = this.form.controls[field];
    return touched && invalid;
  }

  onSubmit(): void {
    const campaignId = this.context.campaignId();
    if (this.saving() || campaignId === null) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.element.nativeElement.querySelector<HTMLElement>('input.ng-invalid')?.focus();
      return;
    }

    this.saving.set(true);
    this.failed.set(false);
    const id = this.countdown()?.id;
    const request = this.form.getRawValue();
    (id === undefined ? this.tracker.add({ campaignId, ...request }) : this.tracker.edit(id, request))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.saved.emit(),
        error: () => {
          this.saving.set(false);
          this.failed.set(true);
          // Without an answer, it may have been saved after all.
          this.tracker.reload();
        },
      });
  }
}
