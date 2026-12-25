import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output } from '@angular/core';

import { OpenId, ShownFight } from '../../shown-fight';
import { RunRosterRow } from './components/run-roster-row/run-roster-row';

/** Everyone in the fight, with the marks to click, and the environment on top. What the host puts inside the tag stays below the rows. */
@Component({
  selector: 'app-run-roster',
  templateUrl: './run-roster.html',
  styleUrl: './run-roster.css',
  imports: [RunRosterRow],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunRoster {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly fight = input.required<ShownFight>();

  /** The GM wants to read this stat block. */
  readonly opened = output<OpenId>();

  /** The host shows one at a time on a small screen. */
  isInSight(): boolean {
    return this.host.getClientRects().length > 0;
  }

  /** Scrolls to the row whose stat block is open. */
  revealOpen(): void {
    this.host.querySelector('[aria-current]')?.closest('li')?.scrollIntoView?.({ block: 'nearest' });
  }

  /** Puts the keyboard on the name whose stat block is open. */
  focusOpen(): void {
    this.host.querySelector<HTMLElement>('[aria-current]')?.focus();
  }
}
