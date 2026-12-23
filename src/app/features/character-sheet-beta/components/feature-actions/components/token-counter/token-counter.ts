import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MAX_TOKENS } from '../../../../utils/actions/pool.utils';

/** How many tokens are on a card, with a minus and a plus to correct it. */
@Component({
  selector: 'app-token-counter',
  templateUrl: './token-counter.html',
  styleUrl: './token-counter.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'group', '[attr.aria-label]': 'label()' },
})
export class TokenCounter {
  readonly label = input.required<string>();
  readonly tokens = input.required<number>();

  readonly tokensChange = output<number>();

  protected readonly max = MAX_TOKENS;

  protected set(tokens: number): void {
    if (tokens >= 0 && tokens <= MAX_TOKENS) this.tokensChange.emit(tokens);
  }
}
