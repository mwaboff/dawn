import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { GmContentBlock, RulePosition } from '../../models/gm-panel.model';
import { FoundRow } from './found-row.directive';

/**
 * Renders the blocks of a rules topic. All chrome comes from the global `.gm-panel__*` vocabulary in
 * `shared/styles/gm-panel.css`, so this component contributes markup and almost no styling.
 */
@Component({
  selector: 'app-gm-panel-blocks',
  templateUrl: './gm-panel-blocks.html',
  styleUrl: './gm-panel-blocks.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoundRow],
  host: { '[class.has-halves]': 'hasHalves()' },
})
export class GmPanelBlocks {
  readonly blocks = input.required<readonly GmContentBlock[]>();
  /** The row to point out, e.g. the one that a search found. It can take the focus. */
  readonly highlight = input<RulePosition>();

  protected readonly hasHalves = computed(() => this.blocks().some(block => this.isHalf(block)));

  protected isHalf(block: GmContentBlock): boolean {
    return block.kind === 'table' && !!block.half;
  }

  protected isHighlighted(block: number, row: number): boolean {
    const position = this.highlight();
    return position?.block === block && position.row === row;
  }

  /** Lets "Major 7/Severe 12" go on below, so that a table with five columns fits in a narrow panel. */
  protected breakable(cell: string): string {
    return cell.replaceAll('/', '/\u200b');
  }

  /** A short line without an end mark, such as "Spending Battle Points", heads the block below it. */
  protected isHeading(paragraph: string): boolean {
    return !/[.:?!]$/.test(paragraph);
  }
}
