import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterRenderEffect, computed, inject, input, output, signal, viewChild, viewChildren } from '@angular/core';

import { Popover } from '../../../../shared/components/popover/popover';
import { SaveProblem } from '../../../../shared/components/save-problem/save-problem';
import { COUNTDOWN_TYPE_OPTIONS, CountdownResponse } from '../../../../shared/models/countdown-api.model';
import { focusAfterRender } from '../../../../shared/utils/focus.utils';
import { CampaignCountdowns } from '../campaign-countdowns.service';
import { countFittingChips } from './chips-that-fit';
import { CountdownChip } from './components/countdown-chip/countdown-chip';
import { CountdownDetails } from './components/countdown-details/countdown-details';
import { CountdownForm } from './components/countdown-form/countdown-form';

/** What the small window shows. `inList` means it was opened from the list of all countdowns. */
type CountdownWindow =
  | { readonly kind: 'all' | 'new' }
  | { readonly kind: 'details' | 'edit'; readonly id: number; readonly inList: boolean };

/**
 * The campaign's countdowns as chips in one row: as many as fit, and "3 more" for the rest. Everything
 * but a tick happens in a small window beside the button that opened it.
 *
 * As a list, on a phone, all of them are there, each with when it ticks and what happens at zero.
 */
@Component({
  selector: 'app-countdown-bar',
  templateUrl: './countdown-bar.html',
  styleUrl: './countdown-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CountdownChip, CountdownDetails, CountdownForm, Popover, SaveProblem],
  host: { '[class.is-list]': 'isList()' },
})
export class CountdownBar {
  protected readonly tracker = inject(CampaignCountdowns);
  private readonly injector = inject(Injector);

  readonly isList = input(false);
  /** A small window is about to show. */
  readonly windowOpened = output<void>();

  private readonly chips = viewChildren('chip', { read: CountdownChip });
  private readonly chipElements = viewChildren<string, ElementRef<HTMLElement>>('chip', { read: ElementRef });
  private readonly moreButton = viewChild<ElementRef<HTMLElement>>('more');
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('add');
  private readonly popover = viewChild(Popover);
  private readonly form = viewChild(CountdownForm);

  private readonly fittingCount = countFittingChips(this.chipElements, this.tracker.countdowns);
  /** Every countdown has a chip, and this many are on screen. */
  readonly shownCount = computed(() => (this.isList() ? this.tracker.countdowns().length : this.fittingCount()));
  readonly hidden = computed(() => this.tracker.countdowns().slice(this.shownCount()));
  readonly hasHiddenFailure = computed(() => this.hidden().some(({ id }) => this.tracker.failures().has(id)));

  private readonly failed = computed(() => this.tracker.countdowns().filter(({ id }) => this.tracker.failures().has(id)));
  /** One line for all of them, because without a connection they fail together. */
  readonly problem = computed(() => {
    const [first, ...others] = this.failed();
    if (others.length > 0) return `${others.length + 1} countdowns are not saved.`;
    if (first) return `${first.name} is not ${this.tracker.failures().get(first.id)}d.`;
    if (!this.tracker.loadFailed()) return '';
    return this.tracker.countdowns().length > 0 ? 'The countdowns may be out of date.' : "Couldn't load the countdowns.";
  });

  private readonly opened = signal<CountdownWindow | null>(null);
  /** The button the window belongs to. */
  private readonly opener = signal<HTMLElement | null>(null);
  /** The countdown in the window. */
  readonly current = computed(() => {
    const opened = this.opened();
    return opened && 'id' in opened ? this.tracker.countdowns().find(({ id }) => id === opened.id) : undefined;
  });
  /** Closed as well when another GM deleted the countdown in it. */
  readonly window = computed(() => {
    const opened = this.opened();
    return opened && 'id' in opened && !this.current() ? null : opened;
  });
  /** The button of an open window, as a list, so that another button gets a window of its own. */
  readonly openers = computed(() => {
    const opener = this.opener();
    return this.window() && opener ? [opener] : [];
  });
  readonly title = computed(() => {
    switch (this.window()?.kind) {
      case 'all': return 'Countdowns';
      case 'new': return 'New countdown';
      case 'edit': return 'Edit countdown';
      default: return this.current()?.name ?? '';
    }
  });

  readonly isFirstLoad = computed(() => this.tracker.loading() && this.tracker.countdowns().length === 0);

  /** Lets a screen reader hear the result of a tick. Reaching zero has a message of its own. */
  readonly announcement = signal('');

  constructor() {
    // A chip can move into "more" under the keyboard, when its value turns into the wider "Now".
    afterRenderEffect(() => {
      const leftOut = this.chipElements().slice(this.shownCount());
      if (leftOut.some(({ nativeElement }) => nativeElement.contains(document.activeElement))) this.moreButton()?.nativeElement.focus();
    });
  }

  /** When it ticks and what happens at zero. */
  protected about({ type, note }: CountdownResponse): string {
    const trigger = COUNTDOWN_TYPE_OPTIONS.find(({ value }) => value === type)?.trigger;
    return note ? `${trigger}\nAt zero: ${note}` : `${trigger}`;
  }

  /** Puts the keyboard at a countdown, or at the nearest thing to it when it has no chip. */
  focusCountdown(id: number): void {
    const chip = this.chips().slice(0, this.shownCount()).find(({ countdown }) => countdown().id === id);
    if (chip) chip.focus();
    else (this.moreButton() ?? this.addButton())?.nativeElement.focus();
  }

  open(window: CountdownWindow, opener: HTMLElement): void {
    if (this.form()?.form.dirty) {
      // Another window would take the place of what was typed.
      this.windowOpened.emit();
      this.popover()?.focusContent();
      return;
    }
    if (this.opener() === opener && this.window()) {
      this.close();
      return;
    }
    this.windowOpened.emit();
    this.opener.set(opener);
    this.opened.set(window);
  }

  /** Shows something else in the window that is open. */
  show(window: CountdownWindow): void {
    this.opened.set(window);
    this.popover()?.focusContent();
  }

  /** An answer that is still coming has to find the form, or a failure would go unseen. */
  close(): void {
    if (this.form()?.saving()) return;
    const chip = this.opener()?.closest('.is-left-out');
    this.opened.set(null);
    // The window gives the focus back to its button, which may have moved into "more" by now.
    if (chip) {
      focusAfterRender(() => {
        const focused = document.activeElement;
        return focused === document.body || chip.contains(focused) ? this.moreButton() : undefined;
      }, this.injector);
    }
  }

  /** For the rules, which the window would lie over. One with something typed in it stays. */
  makeWay(): void {
    if (!this.window() || this.form()?.form.dirty) return;
    // The focus must not go with the window: the rules remember it, as the place to lead back to.
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused.closest('.popover')) this.opener()?.focus({ preventScroll: true });
    this.close();
  }

  change(id: number, by: number): void {
    this.tracker.change(id, by);
    const countdown = this.tracker.countdowns().find(each => each.id === id);
    this.announcement.set(countdown?.currentValue ? `${countdown.name}, ${countdown.currentValue} left` : '');
  }

  onRetry(): void {
    const failed = this.failed();
    if (failed.length === 0) {
      this.tracker.reload();
      return;
    }
    failed.forEach(({ id }) => this.tracker.retry(id));
    // The button that was pressed goes away, and the focus with it.
    this.focusCountdown(failed[0].id);
  }

  onFormDone(): void {
    const window = this.window();
    if (window?.kind === 'edit') this.show({ ...window, kind: 'details' });
    else this.opened.set(null);
  }

  onDeleted(id: number): void {
    const window = this.window();
    this.tracker.remove(id);
    if (window && 'inList' in window && window.inList && this.hidden().length > 0) {
      this.show({ kind: 'all' });
      return;
    }
    this.opened.set(null);
    focusAfterRender(() => this.addButton(), this.injector);
  }
}
