import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, viewChild } from '@angular/core';

import { DiceRollerService } from '../../../../../../../core/services/dice-roller.service';
import { AdvantageState, RollResult } from '../../../../../../models/dice-roller.model';
import { DamageRoll, attackRoll, damageRolls } from '../../../../../../utils/adversary-roll.utils';
import { spelledOutDamage } from '../../../../../../utils/adversary-damage.utils';
import { signed } from '../../../../../../utils/signed.utils';
import { titleCase } from '../../../../../../utils/text.utils';
import { AttackRoll } from '../../../../fight-state';
import { RosterEntry } from '../../../../roster';
import { ShownFight } from '../../../../shown-fight';

/** The standard attack, with its rolls against a player character. The dice window keeps them too. */
@Component({
  selector: 'app-run-attack',
  templateUrl: './run-attack.html',
  styleUrls: ['../run-button.css', './run-attack.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunAttack {
  private readonly dice = inject(DiceRollerService);
  private readonly result = viewChild.required<ElementRef<HTMLElement>>('result');

  readonly fight = input.required<ShownFight>();
  readonly entry = input.required<RosterEntry>();

  readonly modifier = computed(() => this.entry().numbers?.attackModifier);
  readonly text = computed(() => {
    const damage = this.entry().numbers?.damage;
    const modifier = this.modifier();
    return [
      titleCase(this.entry().statBlock?.attackRange),
      modifier !== undefined && `${signed(modifier)} to hit`,
      damage && `${spelledOutDamage(damage)} damage`,
    ].filter(Boolean).join(', ');
  });
  /** Why the damage is not the printed one. */
  readonly damageChange = computed(() => {
    const { damageBefore, isWeakened, tierBefore } = this.entry().numbers ?? {};
    const why = [isWeakened && 'Weakened', tierBefore !== undefined && `Changed from tier ${tierBefore}`].filter(Boolean).join('. ');
    return why && damageBefore ? `${why}, was ${spelledOutDamage(damageBefore)}` : why;
  });
  /** Of this GM turn, for the attack or its damage. */
  readonly rolled = computed(() => this.fight().lastAttackRoll(this.entry()));
  /** The one to show, if there is one. */
  readonly results = computed(() => {
    const rolled = this.rolled();
    return rolled ? [rolled] : [];
  });
  readonly isCritical = computed(() => this.rolled()?.isCritical ?? false);
  readonly damages = computed(() => damageRolls(this.entry().name, this.entry().numbers?.damage, this.isCritical()));
  readonly hasExtraDamage = computed(() => this.fight().run()?.adjustmentBonusDamage ?? false);

  onAttack(advantage?: AdvantageState): void {
    const result = this.dice.roll(attackRoll(this.entry().name, this.modifier() ?? 0, advantage));
    const isCritical = result.total - result.modifierTotal === 20;
    this.show({ total: isCritical ? `${result.total}, critical hit` : `${result.total} to hit`, text: diceOf(result), isCritical });
  }

  onDamage({ request, notation, isHalved }: DamageRoll): void {
    const result = this.dice.roll(request);
    const total = isHalved ? Math.ceil(result.total / 2) : result.total;
    this.show({
      total: `${total} damage${this.hasExtraDamage() ? ', plus 1d4 or 2' : ''}`,
      text: `${notation}: ${diceOf(result)}${isHalved ? `, half of ${result.total}` : ''}`,
      isCritical: this.isCritical(),
    });
  }

  private show(roll: AttackRoll): void {
    this.fight().keepAttackRoll(this.entry(), roll);
    // The button may have been scrolled into view from above, with the result still out of it.
    // Scrolls only then, and only as far as needed.
    this.result().nativeElement.scrollIntoView?.({ block: 'nearest' });
  }
}

/** Such as "higher of 17 and 4, +10". */
function diceOf({ diceResults, modifiers, takeHighest, takeLowest }: RollResult): string {
  const dice = diceResults.map(({ value }) => value);
  const rolled = takeHighest || takeLowest ? `${takeHighest ? 'higher' : 'lower'} of ${dice.join(' and ')}` : `rolled ${dice.join(', ')}`;
  return [rolled, ...modifiers.map(({ value }) => signed(value))].join(', ');
}
