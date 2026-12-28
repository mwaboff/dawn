import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { JournalFear } from '../../../../models/journal-api.model';
import { ResourceTracker } from '../../../resource-tracker/resource-tracker';

/** The Fear as players see it, if the GM shares it. */
@Component({
  selector: 'app-journal-player-fear',
  imports: [ResourceTracker],
  template: `
    <span class="words">Fear {{ fear().value }}</span>
    <app-resource-tracker aria-hidden="true" variant="fear" size="xs" shape="round" [readonly]="true" [showCount]="false" [max]="fear().max" [marked]="fear().value" />
  `,
  styles: `
    :host { display: flex; align-items: center; gap: 12px; min-width: 0; color: var(--color-fear-text); }
    .words { flex: none; min-width: 3.9rem; font-family: var(--font-display); font-weight: 700; }
    app-resource-tracker { flex: 1; min-width: 0; max-width: 17rem; --mark-gap: 4px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlayerFear {
  readonly fear = input.required<JournalFear>();
}
