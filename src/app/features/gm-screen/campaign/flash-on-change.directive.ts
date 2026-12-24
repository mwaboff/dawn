import { Directive, ElementRef, effect, inject, input, untracked } from '@angular/core';

import { PreferencesService } from '../../../core/services/preferences.service';

const HIGHLIGHT = 'var(--color-accent-a30)';

/** Marks a value for a few seconds when it changes, so that the GM sees which one it was. */
@Directive({ selector: '[appFlashOnChange]' })
export class FlashOnChange {
  readonly value = input.required<string | number>({ alias: 'appFlashOnChange' });

  constructor() {
    const preferences = inject(PreferencesService);
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let previous: string | number | null = null;

    effect(() => {
      const value = this.value();
      if (previous !== null && value !== previous) flash(element, untracked(preferences.effectiveMotion) === 'reduced');
      previous = value;
    });
  }
}

function flash(element: HTMLElement, isCalm: boolean): void {
  element.animate(
    [
      { backgroundColor: HIGHLIGHT },
      { backgroundColor: HIGHLIGHT, offset: 0.4 },
      { backgroundColor: 'transparent' },
    ],
    // Without the fade it is there and then gone.
    { duration: 4_000, easing: isCalm ? 'steps(1, end)' : 'linear' },
  );
}
