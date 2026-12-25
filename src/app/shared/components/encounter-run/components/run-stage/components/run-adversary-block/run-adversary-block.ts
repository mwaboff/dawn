import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { restrictedCardMessage } from '../../../../../daggerheart-card/daggerheart-card.model';
import { StatBlockFeatures } from '../../../../../stat-block-features/stat-block-features';
import { signed } from '../../../../../../utils/signed.utils';
import { adversaryName } from '../../../../adversary-names';
import { RosterEntry } from '../../../../roster';
import { ShownFight } from '../../../../shown-fight';
import { RunAttack } from '../run-attack/run-attack';
import { RunConditions } from '../run-conditions/run-conditions';
import { RunCosts } from '../run-costs/run-costs';
import { RunMarks } from '../run-marks/run-marks';
import { RunNote } from '../run-note/run-note';
import { RunRemove } from '../run-remove/run-remove';
import { RunSpotlight } from '../run-spotlight/run-spotlight';

/** The stat block of an adversary in a fight, or of all Minions of a kind, with the same marks as in the roster, larger. */
@Component({
  selector: 'app-run-adversary-block',
  templateUrl: './run-adversary-block.html',
  styleUrls: ['../run-block.css', './run-adversary-block.css'],
  imports: [RunAttack, RunConditions, RunCosts, RunMarks, RunNote, RunRemove, RunSpotlight, StatBlockFeatures],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunAdversaryBlock {
  readonly fight = input.required<ShownFight>();
  readonly entry = input.required<RosterEntry>();

  readonly first = computed(() => this.entry().creatures[0]);

  /** Such as "Spectral Captain, tier 2 leader". The name is left out where the title already says it. */
  readonly kind = computed(() => {
    const { statBlock, numbers } = this.entry();
    if (!statBlock || !numbers) return '';
    const isNamed = adversaryName(this.first()) !== statBlock.name;
    const tier = `${isNamed ? `${statBlock.name}, tier` : 'Tier'} ${numbers.tier} ${numbers.type.toLowerCase()}`;
    return numbers.tierBefore === undefined ? tier : `${tier}, was tier ${numbers.tierBefore}`;
  });
  /** The numbers in one line, for when the roster above leaves no room for more. */
  readonly shortNumbers = computed(() => {
    const { difficulty, majorThreshold, severeThreshold, minionNumber } = this.entry().numbers ?? {};
    const limit = minionNumber === undefined ? `thresholds ${majorThreshold ?? '–'} / ${severeThreshold ?? '–'}` : `Minion ${minionNumber}`;
    return `Difficulty ${difficulty ?? '–'}, ${limit}`;
  });
  readonly experiences = computed(() =>
    this.entry().statBlock?.experiences?.map(({ description, modifier }) => `${description} ${signed(modifier)}`).join(', '));
  readonly restrictedMessage = computed(() => {
    const statBlock = this.entry().statBlock;
    return statBlock?.restricted ? restrictedCardMessage(statBlock.expansionName) : '';
  });

  /** One button for both, so that it keeps the keyboard focus. */
  onInOrOut(): void {
    if (this.entry().isDefeated) this.fight().bringBack(this.entry());
    else this.fight().takeOut(this.entry());
  }
}
