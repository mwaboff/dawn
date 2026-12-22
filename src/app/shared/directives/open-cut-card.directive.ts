import { Directive } from '@angular/core';

/**
 * Lets the "Read the rest" line at the bottom of a cut-off card open it. That line is drawn by
 * flow-surface.css on `EntityCard`'s own fade, so it has no handler of its own; put this once on the
 * page, around the cards.
 *
 * It is a shortcut for the pointer only. The card's header is a real button that says "Expand" with
 * the card's name, and that is what the keyboard and screen readers use.
 */
@Directive({
  selector: '[appOpenCutCard]',
  host: { '(click)': 'onClick($event)' },
})
export class OpenCutCard {
  onClick(event: Event): void {
    const fade = (event.target as Element | null)?.closest?.('.entity-card__fade');
    fade?.closest('app-entity-card')?.querySelector<HTMLButtonElement>('.entity-card__header--interactive')?.click();
  }
}
