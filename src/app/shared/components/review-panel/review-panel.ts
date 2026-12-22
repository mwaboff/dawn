import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * One section of a Review step in beta: a sheet panel whose title can carry a link back to the step
 * it sums up. Style the projected rows with `shared/styles/review-recap.css`.
 */
@Component({
  selector: 'app-review-panel',
  templateUrl: './review-panel.html',
  styleUrls: ['../../styles/review-recap.css', './review-panel.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewPanel {
  readonly title = input.required<string>();
  /** Shows the Edit link. Leave it off while the steps are locked. */
  readonly editable = input(false);
  readonly edit = output<void>();
}
