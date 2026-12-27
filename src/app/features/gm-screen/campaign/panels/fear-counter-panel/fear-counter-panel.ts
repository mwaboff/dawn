import { ChangeDetectionStrategy, Component, ElementRef, Injector, inject, viewChild } from '@angular/core';

import { FEAR_MAX } from '../../../../../shared/components/encounter-run/fight-fear';
import { EVERYONE } from '../../../../../shared/components/journal/audience/audience-changes';
import { AudienceMark } from '../../../../../shared/components/journal/audience/audience-mark';
import { FearSharing } from '../../../../../shared/components/journal/table/fear-sharing';
import { ResourceTracker } from '../../../../../shared/components/resource-tracker/resource-tracker';
import { SaveProblem } from '../../../../../shared/components/save-problem/save-problem';
import { ScreenLayout } from '../../../../../shared/services/screen-layout.service';
import { focusAfterRender } from '../../../../../shared/utils/focus.utils';
import { GmScreenContext } from '../../gm-screen-context.service';

/** The campaign's Fear: a number to read, twelve tokens to set it with one click, and a step either way. */
@Component({
  selector: 'app-fear-counter-panel',
  templateUrl: './fear-counter-panel.html',
  styleUrl: './fear-counter-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AudienceMark, ResourceTracker, SaveProblem],
  host: { '[class.is-phone]': 'isPhone()' },
})
export class FearCounterPanel {
  private readonly context = inject(GmScreenContext);
  private readonly injector = inject(Injector);
  protected readonly sharing = inject(FearSharing);
  protected readonly isPhone = inject(ScreenLayout).isPhone;

  private readonly more = viewChild<ElementRef<HTMLButtonElement>>('more');

  protected readonly everyone = EVERYONE;
  readonly max = FEAR_MAX;
  readonly fear = this.context.fear;
  readonly saving = this.context.fearSaving;
  readonly failed = this.context.fearFailed;

  adjust(delta: number): void {
    this.set(Math.min(FEAR_MAX, Math.max(0, this.fear() + delta)));
  }

  set(fear: number): void {
    if (fear !== this.fear()) this.context.setFear(fear);
  }

  onRetry(): void {
    this.context.setFear(this.fear());
    this.returnToSteps();
  }

  onDropChange(): void {
    this.context.dropFearChange();
    this.returnToSteps();
  }

  /** The button that was pressed goes away, and the focus with it. */
  private returnToSteps(): void {
    focusAfterRender(() => this.more(), this.injector);
  }
}
