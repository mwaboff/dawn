import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, input, output, viewChild } from '@angular/core';

/** Stands over the Journal for as long as the GM sees it as one of the players. Nothing else in the Journal is as light. */
@Component({
  selector: 'app-journal-see-as-bar',
  template: `
    <h2 #title tabindex="-1">As {{ name() }} sees it</h2>
    <button type="button" (click)="done.emit()">Done</button>
  `,
  styles: `
    :host { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 52px; padding: 0 8px 0 16px; background: var(--color-parchment); color: var(--color-bg-dark); }
    h2 { min-width: 0; padding-block: 8px; font-size: 1rem; font-weight: 700; line-height: 1.3; color: inherit; overflow-wrap: anywhere; }
    h2:focus { outline: none; }
    button { flex: none; min-width: 72px; min-height: 44px; padding: 0 14px; border: 1px solid currentColor; border-radius: 4px; font-family: var(--font-display); font-size: .9375rem; font-weight: 600; cursor: pointer; }
    button:hover { background: color-mix(in srgb, var(--color-bg-dark) 12%, transparent); }
    button:focus-visible { outline: 2px solid var(--color-bg-dark); outline-offset: 2px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeeAsBar {
  readonly name = input.required<string>();
  readonly done = output<void>();
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  constructor() {
    // The button that led here is gone.
    afterNextRender(() => this.title().nativeElement.focus({ preventScroll: true }));
  }
}
