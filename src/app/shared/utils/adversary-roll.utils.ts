import { AdvantageState, DICE_SIDES, DICE_TYPES, DiceType, RollRequest } from '../models/dice-roller.model';

/** Damage that can be rolled: "2d6+3", or for a changed tier one of two. */
export interface DamageRoll {
  /** As it is written, without the kind of damage. */
  readonly notation: string;
  readonly request: RollRequest;
  /** Half of the total counts, for a weakened Horde in another tier. */
  readonly isHalved: boolean;
}

/** A d20 with the attack modifier. Unlike a player character's, advantage is a second d20 of which one counts. */
export function attackRoll(name: string, modifier: number, advantage?: AdvantageState): RollRequest {
  return {
    dice: [{ type: 'd20', count: advantage ? 2 : 1 }],
    includeDuality: false,
    label: `${name}: attack`,
    modifiers: modifier === 0 ? [] : [{ label: 'Attack', value: modifier }],
    takeHighest: advantage === 'advantage' || undefined,
    takeLowest: advantage === 'disadvantage' || undefined,
    showDice: true,
  };
}

/**
 * Reads damage as {@link shownDamage} writes it, such as "3d8+3 to 3d12+5 phy". Fixed damage has no dice, so no roll.
 *
 * @param isCritical adds the highest value of the dice to the roll
 */
export function damageRolls(name: string, damage: string | undefined, isCritical = false): DamageRoll[] {
  if (!damage) return [];
  const isHalved = damage.startsWith('about half of ');
  return [...damage.matchAll(/(\d+)(d\d+)([+-]\d+)?/g)].flatMap(([notation, count, type, modifier]) => {
    if (!isDiceType(type)) return [];
    const modifiers = [
      ...(isCritical ? [{ label: 'Critical', value: Number(count) * DICE_SIDES[type] }] : []),
      ...(modifier ? [{ label: 'Damage', value: Number(modifier) }] : []),
    ];
    const request: RollRequest = {
      dice: [{ type, count: Number(count) }],
      includeDuality: false,
      label: `${name}: ${isCritical ? 'critical ' : ''}damage`,
      modifiers,
      showDice: true,
    };
    return [{ notation, request, isHalved }];
  });
}

function isDiceType(type: string): type is DiceType {
  return (DICE_TYPES as readonly string[]).includes(type);
}
