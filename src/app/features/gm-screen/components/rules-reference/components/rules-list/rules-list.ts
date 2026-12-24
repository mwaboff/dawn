import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { STATIC_GM_PANELS } from '../../../../content/panel-registry';
import { PANEL_CATEGORY_ORDER, RulePlace } from '../../../../models/gm-panel.model';
import { PinnedRules } from '../../pinned-rules.service';
import { PinButton } from '../pin-button/pin-button';

/** Every rules topic: the pinned ones first, then all of them by category. */
@Component({
  selector: 'app-rules-list',
  templateUrl: './rules-list.html',
  styleUrl: './rules-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PinButton],
})
export class RulesList {
  /** The topic that is open beside the list. */
  readonly currentId = input<string>();
  readonly opened = output<RulePlace>();

  protected readonly pinned = inject(PinnedRules).topics;
  protected readonly categories = PANEL_CATEGORY_ORDER.map(name => ({
    name,
    topics: STATIC_GM_PANELS.filter(topic => topic.category === name),
  }));
}
