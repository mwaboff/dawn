import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * One line that says something couldn't be saved or loaded, with a button to try again. Other ways
 * out, such as dropping the change, go inside as `btn btn--secondary btn--sm` buttons.
 *
 * It has a solid background. Next to controls that people tap quickly, lay it over the row with
 * `position: absolute`, away from those controls, so that nothing moves when it appears.
 */
@Component({
  selector: 'app-save-problem',
  templateUrl: './save-problem.html',
  styleUrl: './save-problem.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SaveProblem {
  readonly message = input.required<string>();
  /**
   * What a screen reader says for the button. Start with "Try again", as in "Try again to save Fear".
   * Leave it out when trying again can't work, and there is no button.
   */
  readonly retryLabel = input<string>();

  readonly retry = output<void>();
}
