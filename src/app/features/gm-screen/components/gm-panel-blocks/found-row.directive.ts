import { Directive, input } from '@angular/core';

/** A row of a rules topic. If it is the one to point out, it stands out and can take the focus. */
@Directive({
  selector: '[appFoundRow]',
  host: {
    '[class.is-found]': 'appFoundRow()',
    '[attr.tabindex]': 'appFoundRow() ? -1 : null',
  },
})
export class FoundRow {
  readonly appFoundRow = input.required<boolean>();
}
