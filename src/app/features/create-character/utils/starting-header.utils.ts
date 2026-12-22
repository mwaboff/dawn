import { HeaderClass, HeaderStat } from '../../../shared/components/flow-header/flow-header';
import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { INITIAL_ASSIGNMENTS } from '../models/trait.model';
import { previewCharacterSheet } from './starting-stats.utils';

type Selections = Parameters<typeof previewCharacterSheet>[0];

/** What the player has chosen so far. Any of it can still be missing. */
export interface HeaderSelections extends Partial<Omit<Selections, 'name' | 'traits'>> {
  traits: Selections['traits'] | null;
  /** The armor step is done, so having no armor is an answer rather than a gap. */
  armorSettled: boolean;
}

const NOT_CHOSEN: CardData = { id: 0, name: '', description: '', cardType: 'class' };

/**
 * Header numbers for a half-built character. They come from the same preview as the Review step, so
 * the two cannot disagree once everything is chosen.
 */
export function startingHeaderStats(selections: HeaderSelections): HeaderStat[] {
  const sheet = previewCharacterSheet({
    name: '',
    classCard: selections.classCard ?? NOT_CHOSEN,
    subclassCard: selections.subclassCard ?? NOT_CHOSEN,
    ancestryCard: selections.ancestryCard ?? NOT_CHOSEN,
    communityCard: selections.communityCard ?? NOT_CHOSEN,
    traits: selections.traits ?? INITIAL_ASSIGNMENTS,
    primaryWeapon: selections.primaryWeapon ?? null,
    secondaryWeapon: selections.secondaryWeapon ?? null,
    armor: selections.armor ?? null,
    experiences: selections.experiences ?? [],
    domainCards: selections.domainCards ?? [],
  });
  const classKnown = selections.classCard !== undefined;
  const armorKnown = selections.armorSettled || !!selections.armor;

  return [
    { label: 'Evasion', value: classKnown ? sheet.evasion.modified : null },
    { label: 'Armor', value: armorKnown ? sheet.armorScore.modified : null },
    { label: 'HP', value: classKnown ? sheet.hitPointMax.modified : null },
  ];
}

export function startingHeaderClasses(classCard?: CardData, subclassCard?: CardData): HeaderClass[] {
  return classCard ? [{ className: classCard.name, subclassName: subclassCard?.name }] : [];
}
