import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input, output } from '@angular/core';

import { restrictedCardMessage } from '../../../../../daggerheart-card/daggerheart-card.model';
import { QuantityStepper } from '../../../../../quantity-stepper/quantity-stepper';
import { ResourceTracker } from '../../../../../resource-tracker/resource-tracker';
import { SaveProblem } from '../../../../../save-problem/save-problem';
import { StatBlockFeatures } from '../../../../../stat-block-features/stat-block-features';
import { focusCentered } from '../../../../../../utils/focus.utils';
import { titleCase } from '../../../../../../utils/text.utils';
import { adversaryName } from '../../../../adversary-names';
import { RosterEntry } from '../../../../roster';
import { CreatureMark, RunMinions } from '../run-minions/run-minions';
import { RunNote } from '../run-note/run-note';

/** The stat block of an adversary in a fight, or of all Minions of a kind, with the same marks as in the roster, larger. */
@Component({
  selector: 'app-run-adversary-block',
  templateUrl: './run-adversary-block.html',
  styleUrls: ['../run-block.css', './run-adversary-block.css'],
  imports: [QuantityStepper, ResourceTracker, RunMinions, RunNote, SaveProblem, StatBlockFeatures],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunAdversaryBlock {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  readonly entry = input.required<RosterEntry>();
  readonly tokens = input(0);
  readonly readonly = input(false);
  /** What could not be saved, such as "Stress" and "Note". */
  readonly notSaved = input<readonly string[]>([]);

  /** For Minions, how many are defeated. */
  readonly hpMarked = output<number>();
  readonly stressMarked = output<number>();
  /** One Minion of a kind. */
  readonly creatureHpMarked = output<CreatureMark>();
  readonly creatureStressMarked = output<CreatureMark>();
  readonly tokenAdded = output<void>();
  readonly tokenRemoved = output<void>();
  readonly takenOut = output<void>();
  readonly broughtBack = output<void>();
  /** For every key, so that nothing typed is only kept here. */
  readonly noteChange = output<string>();
  readonly noteDone = output<void>();
  readonly retrySave = output<void>();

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
  readonly attack = computed(() => {
    const { statBlock, numbers } = this.entry();
    if (!statBlock || !numbers) return '';
    const { attackModifier, damage } = numbers;
    return [
      titleCase(statBlock.attackRange),
      attackModifier !== undefined && `${withSign(attackModifier)} to hit`,
      damage && `${damage} damage`,
    ].filter(Boolean).join(', ');
  });
  /** Why the damage is not the printed one. */
  readonly damageChange = computed(() => {
    const { damageBefore, isWeakened, tierBefore } = this.entry().numbers ?? {};
    const why = [isWeakened && 'Weakened', tierBefore !== undefined && `Changed from tier ${tierBefore}`].filter(Boolean).join('. ');
    return why && damageBefore ? `${why}, was ${damageBefore}` : why;
  });
  readonly experiences = computed(() =>
    this.entry().statBlock?.experiences?.map(({ description, modifier }) => `${description} ${withSign(modifier)}`).join(', '));
  readonly restrictedMessage = computed(() => {
    const statBlock = this.entry().statBlock;
    return statBlock?.restricted ? restrictedCardMessage(statBlock.expansionName) : '';
  });

  readonly notSavedMarks = computed(() => this.notSaved().filter(label => label !== 'Note'));
  readonly isNoteNotSaved = computed(() => this.notSaved().includes('Note'));

  /** The button goes with its message. */
  onRetry(): void {
    this.retrySave.emit();
    focusCentered(() => this.host.querySelector<HTMLElement>('.block__numbers [tabindex="0"]'), this.injector);
  }
}

function withSign(modifier: number): string {
  return modifier < 0 ? `−${-modifier}` : `+${modifier}`;
}
