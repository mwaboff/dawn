import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';

import { PinnedRules } from '../../../components/rules-reference/pinned-rules.service';

/** The pinned rules topics, one click away from every tab. */
@Component({
  selector: 'app-pinned-rules',
  templateUrl: './pinned-rules-panel.html',
  styleUrl: './pinned-rules-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PinnedRulesPanel {
  readonly opened = output<string>();
  protected readonly topics = inject(PinnedRules).topics;
}
