import { CompanionDraft } from '../models/companion-draft.model';

/** A companion's two starting Experiences are a fixed rules requirement (core-01:1319: "Create
 * two Experiences… Start with +2 in both"), not an optional flourish -- so a draft with fewer
 * than two named Experiences is not a legal starting state and must not be submitted. */
const REQUIRED_EXPERIENCE_COUNT = 2;

/** The first thing a drafted companion still needs before it can be created, or null once it has it all. */
export function companionStillNeeds(draft: CompanionDraft): string | null {
  if (draft.payload.name.trim().length === 0) return 'a name';
  if (draft.payload.attackName.trim().length === 0) return 'an attack name';

  const named = draft.experiences.filter(exp => exp.name.trim().length > 0).length;
  if (named >= REQUIRED_EXPERIENCE_COUNT) return null;
  return named === 0 ? 'two Experiences' : 'a second Experience';
}

/**
 * Whether a drafted companion is complete enough to actually create: its two required fields
 * (`COMPANION_FORM_SCHEMA` marks `name`/`attackName` `required`) AND both starting Experiences
 * named. `CompanionCreator` emits a draft on every change regardless of completeness, so partial
 * progress survives tab navigation. The Companion step stays open until this is true, and submit
 * and Review ask the same question, so they can never disagree about what will be created.
 */
export function isCompanionDraftReady(draft: CompanionDraft | null): draft is CompanionDraft {
  return draft !== null && companionStillNeeds(draft) === null;
}
