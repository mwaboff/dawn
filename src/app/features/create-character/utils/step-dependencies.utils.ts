import { TabId } from '../models/create-character.model';

/**
 * For each wizard step, the earlier steps its answer is only valid for. This is the single
 * description of what a changed choice invalidates: a step that is not listed (traits, equipment,
 * Experiences) keeps its answer whatever else changes.
 *
 * Three rules touch only part of a step or depend on the new value, so they live with their
 * handlers in `CreateCharacter`: magic weapons need a subclass with a Spellcast trait, a class item
 * belongs to one class, and renaming an Experience does not disturb the bonus spent on it.
 */
const STEP_DEPENDENCIES: Partial<Record<TabId, readonly TabId[]>> = {
  subclass: ['class'],
  companion: ['subclass'],
  'martial-stances': ['subclass'],
  ancestry: ['class'],
  community: ['class'],
  'domain-cards': ['subclass'],
  bonuses: ['subclass', 'ancestry', 'community', 'experiences', 'domain-cards'],
};

/** Every step whose answer stops being valid when `changed` gets a different answer or none. */
export function stepsInvalidatedBy(changed: TabId): TabId[] {
  const invalidated = new Set<TabId>();
  const visit = (step: TabId): void => {
    for (const [dependent, dependencies] of Object.entries(STEP_DEPENDENCIES) as [TabId, readonly TabId[]][]) {
      if (dependencies.includes(step) && !invalidated.has(dependent)) {
        invalidated.add(dependent);
        visit(dependent);
      }
    }
  };
  visit(changed);
  return [...invalidated];
}
