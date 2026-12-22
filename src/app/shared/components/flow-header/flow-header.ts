import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { LockIcon } from '../lock-icon/lock-icon';

export interface HeaderStat {
  label: string;
  /** Null until the player's choices settle it, or when it is `locked`. */
  value: number | null;
  /** Hidden because the player has no access to what it comes from. Drawn as a lock, like the sheet. */
  locked?: boolean;
  /** What it becomes, when the choices on this page change it. */
  next?: number;
}

export interface HeaderClass {
  className: string;
  subclassName?: string;
}

/**
 * The character sheet's header on the pages that build the character, so creation and level-up look
 * like the sheet being filled in. Content goes where the name would be: creation puts its name and
 * pronoun fields there.
 */
@Component({
  selector: 'app-flow-header',
  imports: [NgTemplateOutlet, LockIcon],
  templateUrl: './flow-header.html',
  styleUrls: ['../../styles/sheet-header.css', './flow-header.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.flow-header--fields]': '!name()' },
})
export class FlowHeader {
  readonly name = input<string>();
  readonly pronouns = input<string>();
  readonly classes = input<readonly HeaderClass[]>([]);
  /** Ancestry and community, e.g. "Clank, Highborne". */
  readonly lineage = input('');
  /** Anything special about this visit, e.g. "Entering Tier 3". */
  readonly note = input<string | null>(null);
  readonly level = input.required<Pick<HeaderStat, 'value' | 'next'>>();
  readonly stats = input.required<readonly HeaderStat[]>();
}
