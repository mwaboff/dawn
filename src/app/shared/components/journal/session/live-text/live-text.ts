import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** What the GM is writing live, letter by letter. What it will look like comes with the end. */
@Component({
  selector: 'app-journal-live-text',
  template: '<p><span class="live">Live</span>{{ text() }}<i class="caret" aria-hidden="true"></i></p>',
  styles: `
    :host { display: block; min-width: 0; }
    /* As the text of the Journal, so that nothing moves at the end. */
    p { max-width: 33em; font-size: 1.0625rem; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
    :host(.is-one-line) p { max-width: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .live { margin-right: 8px; font-size: .9375rem; color: var(--color-accent-bright); }
    .caret { display: inline-block; width: 2px; height: 1.1em; margin-left: 2px; vertical-align: -.2em; background: var(--color-accent-bright); animation: blink 1.1s steps(1) infinite; }
    @keyframes blink { 50% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .caret { animation: none; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveText {
  readonly text = input.required<string>();
}
