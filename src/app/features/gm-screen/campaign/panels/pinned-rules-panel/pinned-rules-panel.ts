import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { PinnedRules } from '../../../components/rules-reference/pinned-rules.service';

/** The pinned rules topics, one click away from every tab. */
@Component({
  selector: 'app-pinned-rules',
  templateUrl: './pinned-rules-panel.html',
  styleUrl: './pinned-rules-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.can-fold]': 'canFold()' },
})
export class PinnedRulesPanel {
  /** Only their name, until the GM unfolds them: for a page that needs the room. */
  readonly canFold = input(false);
  readonly opened = output<string>();
  protected readonly pinned = inject(PinnedRules);
  protected readonly isFolded = computed(() => this.canFold() && !this.pinned.isUnfolded());
}
