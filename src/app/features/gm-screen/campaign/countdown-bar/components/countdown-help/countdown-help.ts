import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

/**
 * The collapsible countdown reference: how to design one, how big to make it, when to tick it,
 * and how to run a chase.
 *
 * Extracted from {@link CountdownForm} rather than left inline -- it is static reference content
 * with a single toggle, and it was the bulk of that template.
 *
 * Rules: core rulebook, pp. 162-164.
 */
@Component({
  selector: 'app-countdown-help',
  templateUrl: './countdown-help.html',
  styleUrl: './countdown-help.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CountdownHelp {
  readonly open = signal(false);

  toggle(): void {
    this.open.update(open => !open);
  }
}
