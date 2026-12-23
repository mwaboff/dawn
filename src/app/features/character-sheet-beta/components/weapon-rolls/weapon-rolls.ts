import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DiceRollerService } from '../../../../core/services/dice-roller.service';
import { RollOption, RollOptionsDirective } from '../../../../shared/components/roll-options/roll-options.directive';
import { RollRequest } from '../../../../shared/models/dice-roller.model';
import { WeaponTrait } from '../../../../shared/models/weapon-api.model';
import { ModifierIndicator } from '../../../character-sheet/components/modifier-indicator/modifier-indicator';
import { DisplayStat, WeaponDisplay } from '../../../character-sheet/models/character-sheet-view.model';
import { buildWeaponAttackRollRequest, buildWeaponDamageRollRequest } from '../../../character-sheet/utils/roll-request.utils';
import { ActionSheet } from '../../models/card-action.model';

/** The damage and attack rolls of an equipped weapon, each with what cards add to it. */
@Component({
  selector: 'app-weapon-rolls',
  imports: [ModifierIndicator, RollOptionsDirective],
  templateUrl: './weapon-rolls.html',
  styleUrl: './weapon-rolls.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WeaponRolls {
  readonly weapon = input.required<WeaponDisplay>();
  readonly sheet = input.required<ActionSheet>();

  private readonly diceRoller = inject(DiceRollerService);

  /** Null when the weapon's damage can't be rolled, so its text is shown without a button. */
  protected readonly damage = computed(() => {
    const { proficiency, damageBonuses } = this.sheet();
    return buildWeaponDamageRollRequest(this.weapon(), proficiency, damageBonuses);
  });
  protected readonly damageModifier = computed(() => totalOf(this.damage()));

  protected readonly attack = computed(() => {
    const { traits, attackBonuses } = this.sheet();
    const weapon = this.weapon();
    const value = traits[weapon.trait.toUpperCase() as WeaponTrait];
    return value === undefined ? null : buildWeaponAttackRollRequest(weapon, value, attackBonuses);
  });
  protected readonly attackModifier = computed(() => totalOf(this.attack()));

  protected readonly attackText = computed(() => {
    const { modified } = this.attackModifier();
    return `${this.weapon().trait} ${modified < 0 ? modified : `+${modified}`}`;
  });

  /** Rolling changes nothing, so anyone looking at the sheet can do it. */
  protected roll(request: RollRequest, option: RollOption = 'normal'): void {
    this.diceRoller.externalTrigger({ ...request, advantage: option === 'normal' ? undefined : option });
  }
}

/** The first modifier is the weapon's or character's own. The others are added to it. */
function totalOf(request: RollRequest | null): DisplayStat {
  const [own, ...added] = request?.modifiers ?? [];
  const base = own?.value ?? 0;
  const modified = added.reduce((sum, { value }) => sum + value, base);
  return {
    base,
    modified,
    hasModifier: modified !== base,
    modifierSources: added.map(({ label, value }) => ({ sourceName: label, operation: 'ADD', value })),
  };
}
