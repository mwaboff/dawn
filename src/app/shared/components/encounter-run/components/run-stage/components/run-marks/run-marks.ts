import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input } from '@angular/core';

import { focusCentered } from '../../../../../../utils/focus.utils';
import { QuantityStepper } from '../../../../../quantity-stepper/quantity-stepper';
import { ResourceTracker } from '../../../../../resource-tracker/resource-tracker';
import { SaveProblem } from '../../../../../save-problem/save-problem';
import { RosterEntry } from '../../../../roster';
import { ShownFight } from '../../../../shown-fight';
import { RunMinions } from '../run-minions/run-minions';

/** The numbers a hit is compared with, and the marks to click. */
@Component({
  selector: 'app-run-marks',
  templateUrl: './run-marks.html',
  styleUrls: ['../run-block.css', './run-marks.css'],
  imports: [QuantityStepper, ResourceTracker, RunMinions, SaveProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunMarks {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  readonly fight = input.required<ShownFight>();
  readonly entry = input.required<RosterEntry>();

  readonly first = computed(() => this.entry().creatures[0]);
  readonly tokens = computed(() => this.fight().tokensOf(this.entry()));
  /** The note says it at its own box. */
  readonly notSaved = computed(() => this.fight().notSaved(this.entry()).filter(label => label !== 'Note'));

  /** The button goes with its message. */
  onRetry(): void {
    this.fight().retry(this.entry());
    focusCentered(() => this.host.querySelector<HTMLElement>('.block__numbers [tabindex="0"]'), this.injector);
  }
}
