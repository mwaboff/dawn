import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChildren } from '@angular/core';

import { isRovingTabKey, nextRovingTabIndex } from '../../utils/roving-tabindex.utils';

/**
 * `hope` swaps the box for the diamond treatment (`.resource-box--hope` in `styles.css`);
 * `stress` tags each box `.resource-box--stress` for any future stress-specific styling hook;
 * `armor` draws shields; `fear` draws the GM's purple tokens.
 */
export type ResourceTrackerVariant = 'default' | 'hope' | 'stress' | 'armor' | 'fear';

/**
 * The HP / Stress / Hope / Armor / Focus box tracker used across the character sheet, wrapping
 * the global `.resource-row` / `.resource-box` classes in `styles.css` rather than redefining
 * them. Clicking a box marks up to it; clicking the already-marked top box unmarks it.
 *
 * The boxes are one tab stop. The arrow keys, Home and End move between them.
 */
@Component({
  selector: 'app-resource-tracker',
  templateUrl: './resource-tracker.html',
  styleUrl: './resource-tracker.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResourceTracker {
  readonly max = input.required<number>();
  readonly marked = input.required<number>();
  /** Visible `.resource-row__label` text. Leave empty to omit the label, e.g. when a host
   * renders its own (differently styled) label alongside the tracker. */
  readonly label = input<string>('');
  readonly variant = input<ResourceTrackerVariant>('default');
  /** `sm` is for places where many trackers are on screen at once. `xs` is too small to press:
   * use it only with `readonly`. */
  readonly size = input<'md' | 'sm' | 'xs'>('md');
  readonly shape = input<'box' | 'round'>('box');
  /** Turn off when the host shows the number itself. */
  readonly showCount = input(true);
  /** Prefix for a per-box `id`, so multiple trackers on one page don't collide. */
  readonly idPrefix = input<string>('');
  /** Spoken label for each box's `aria-label`; falls back to `label()` when unset. */
  readonly ariaLabel = input<string>('');
  /** Extra boxes appended after `max()`, styled with `.resource-box--companion` -- e.g. Hope
   * slots granted by a companion's `Light in the Dark` Training (`--color-card-companion`). */
  readonly bonusCount = input<number>(0);
  /** Spoken qualifier distinguishing a bonus box from a normal one. Bonus boxes are otherwise
   * only distinguished by colour, which a screen reader cannot convey. */
  readonly bonusLabel = input<string>('bonus');
  /** Renders the boxes as non-interactive. Use when the viewer may see the resource but not
   * change it, so the control doesn't look live and silently do nothing. */
  readonly readonly = input(false);

  /** Draws a box for each mark that no longer has a slot, so the player can see and clear it.
   * Otherwise only the count shows it. */
  readonly showExtraMarks = input(false);

  readonly markedChange = output<number>();

  private readonly boxes = viewChildren<ElementRef<HTMLButtonElement>>('box');
  /** Which box has the keyboard focus, if any. */
  protected readonly focusedBox = signal<number | null>(null);

  readonly totalBoxes = computed(() => Math.max(0, this.max()) + Math.max(0, this.bonusCount()));
  readonly extraMarks = computed(() =>
    this.showExtraMarks() ? Math.max(0, this.marked() - this.totalBoxes()) : 0,
  );
  readonly boxNumbers = computed(() =>
    Array.from({ length: this.totalBoxes() + this.extraMarks() }, (_, i) => i + 1),
  );
  readonly boxAriaLabel = computed(() => this.ariaLabel() || this.label());

  /** The box that Tab reaches: the last marked one, which is where the next change most likely is. */
  readonly tabStop = computed(() =>
    Math.min(this.focusedBox() ?? Math.max(1, this.marked()), this.boxNumbers().length),
  );

  ariaLabelFor(index: number): string {
    const base = `${this.boxAriaLabel()} ${index}`;
    if (this.isExtraMark(index)) return `${base} (over your limit)`;
    return this.isBonusBox(index) ? `${base} (${this.bonusLabel()})` : base;
  }

  toggle(index: number): void {
    if (this.readonly()) return;
    const current = this.marked();
    const next = current === index ? index - 1 : index;
    this.markedChange.emit(Math.max(0, Math.min(next, this.boxNumbers().length)));
  }

  onKeydown(event: KeyboardEvent, index: number): void {
    if (!isRovingTabKey(event.key)) return;
    event.preventDefault();
    const next = nextRovingTabIndex(event.key, index - 1, this.boxNumbers().length);
    this.boxes()[next]?.nativeElement.focus();
  }

  boxId(index: number): string | null {
    return this.idPrefix() ? `${this.idPrefix()}-${index}` : null;
  }

  isBonusBox(index: number): boolean {
    return index > this.max() && !this.isExtraMark(index);
  }

  isExtraMark(index: number): boolean {
    return index > this.totalBoxes();
  }
}
