import { HeaderStat } from '../../../shared/components/flow-header/flow-header';
import { CharacterSheetView, DisplayStat } from '../../character-sheet/models/character-sheet-view.model';
import { LevelUpPreview } from './level-up-preview.utils';

/** The sheet's shields, each with what this level-up makes of it. Hope has no shield, so it joins only when it changes. */
export function levelUpHeaderStats({ before, after }: LevelUpPreview): HeaderStat[] {
  const stat = (label: string, pick: (view: CharacterSheetView) => DisplayStat): HeaderStat =>
    ({ label, value: pick(before).modified, next: pick(after).modified });

  const hope = stat('Hope', view => view.hopeMax);

  return [
    stat('Evasion', view => view.evasion),
    before.armorRestricted ? { label: 'Armor', value: null, locked: true } : stat('Armor', view => view.armorScore),
    stat('HP', view => view.hitPointMax),
    stat('Stress', view => view.stressMax),
    stat('Prof', view => view.proficiency),
    ...(hope.next === hope.value ? [] : [hope]),
  ];
}

/** "Clank, Highborne", leaving out cards the player has no access to. */
export function lineageOf(view: CharacterSheetView): string {
  return [...view.ancestryCards, ...view.communityCards].filter(card => !card.restricted).map(card => card.name).join(', ');
}
