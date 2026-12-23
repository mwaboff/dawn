import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export type PickKey = string | number;

export interface PickItem {
  readonly key: PickKey;
  readonly text: string;
  /** A short fact at the end of the row, such as "+2". */
  readonly detail?: string;
}

/** Group names must be unique in the document. */
let nextListId = 0;

/** Picks a set number of items: radio buttons for one, checkboxes for more. */
@Component({
  selector: 'app-pick-list',
  templateUrl: './pick-list.html',
  styleUrl: './pick-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PickList {
  readonly heading = input.required<string>();
  readonly items = input.required<readonly PickItem[]>();
  /** How many to pick. */
  readonly picks = input.required<number>();
  readonly picked = input.required<readonly PickKey[]>();

  readonly pickedChange = output<PickKey[]>();

  protected readonly groupName = `pick-list-${nextListId++}`;
  protected readonly full = computed(() => this.picks() > 1 && this.picked().length >= this.picks());

  protected toggle(key: PickKey): void {
    if (this.picks() === 1) this.pickedChange.emit([key]);
    else if (this.picked().includes(key)) this.pickedChange.emit(this.picked().filter(other => other !== key));
    else this.pickedChange.emit([...this.picked(), key]);
  }
}
