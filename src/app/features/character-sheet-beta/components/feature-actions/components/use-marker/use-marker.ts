import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ActionUses } from '../../../../models/card-action.model';

/** Ids must be unique in the document. */
let nextMarkerId = 0;

/** Marks the spent uses of a limited action: one checkbox per use, then its limit in words. */
@Component({
  selector: 'app-use-marker',
  templateUrl: './use-marker.html',
  styleUrl: './use-marker.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UseMarker {
  readonly uses = input.required<ActionUses>();

  readonly usedChange = output<number>();

  protected readonly id = `use-marker-${nextMarkerId++}`;
  protected readonly numbers = computed(() => Array.from({ length: this.uses().max }, (_, index) => index + 1));

  protected nameOf(use: number): string {
    const { label, max } = this.uses();
    return max === 1 ? `${label}, used` : `${label}, use ${use} of ${max}`;
  }
}
