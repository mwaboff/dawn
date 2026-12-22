import { titleCase } from '../../../shared/utils/text.utils';
import { formatComboDie, stepComboDie } from '../../character-sheet/utils/combo-die.utils';
import { AdvancementChoice } from '../models/level-up-api.model';
import { LevelUpPreview, StatChange } from './level-up-preview.utils';

export interface ReviewChange {
  label: string;
  /** Null for something the character does not have yet. */
  before: string | null;
  after: string;
}

/** Every number this level-up changes, worded for Review. */
export function reviewChanges(preview: LevelUpPreview): ReviewChange[] {
  // An unset Combo Die is still the starting one.
  const die = (view: LevelUpPreview['before']) => formatComboDie(stepComboDie(view.comboDie, 0));
  const [dieBefore, dieAfter] = [die(preview.before), die(preview.after)];

  return [
    ...preview.stats.map(change => worded(change, String)),
    ...(dieBefore === dieAfter ? [] : [{ label: 'Combo Die', before: dieBefore, after: dieAfter }]),
    ...[...preview.traits, ...preview.experiences].map(change => worded(change, signed)),
  ];
}

function worded(change: StatChange, format: (value: number) => string): ReviewChange {
  return {
    label: change.label,
    before: change.before === null ? null : format(change.before),
    after: format(change.after),
  };
}

function signed(value: number): string {
  return value < 0 ? `${value}` : `+${value}`;
}

/** The names behind an advancement that boosts chosen traits or Experiences; empty for any other. */
export function boostedNames(
  choice: AdvancementChoice,
  experiences: readonly { id: number; description: string }[],
  newExperience: string,
): string[] {
  const chosen = new Set(choice.experienceIds ?? []);
  return [
    ...(choice.traits ?? []).map(trait => titleCase(trait)),
    ...experiences.filter(e => chosen.has(e.id)).map(e => e.description),
    ...(choice.boostNewExperience ? [newExperience.trim()] : []),
  ];
}
