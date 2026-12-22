import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * Back, what is still missing, and one gold button, pinned to the bottom of a flow in beta.
 *
 * While something is missing the gold button stays focusable and is described by the reason, so a
 * keyboard or screen reader user can always find out why it does nothing.
 */
@Component({
  selector: 'app-flow-footer',
  templateUrl: './flow-footer.html',
  styleUrl: './flow-footer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlowFooter {
  /** Empty on the first step, which has no Back. Null counts too: `?.` in a template gives null. */
  readonly previousLabel = input<string | null>();
  /** Empty on the last step, where the gold button submits instead. */
  readonly nextLabel = input<string | null>();
  readonly submitLabel = input.required<string>();
  /** Why the player cannot go on yet, or null when they can. */
  readonly missing = input<string | null>(null);
  /** A button beside the reason that takes the player to where they can fix it. */
  readonly fixLabel = input<string | null>(null);
  /** Holds the player on this step. */
  readonly locked = input(false);
  /** A save is running. */
  readonly busy = input(false);

  readonly fix = output<void>();
  readonly previous = output<void>();
  readonly next = output<void>();
  readonly submitted = output<void>();

  readonly blocked = computed(() => this.missing() !== null || this.busy());

  onPrimary(): void {
    if (this.blocked()) return;
    if (this.nextLabel()) {
      this.next.emit();
    } else {
      this.submitted.emit();
    }
  }
}
