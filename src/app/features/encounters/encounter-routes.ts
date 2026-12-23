import { ResolveFn, UrlMatcher } from '@angular/router';

/**
 * Path constants for the `/encounters` feature, so the router config, the navbar link, and every
 * `router.navigate`/`routerLink` call site build the same strings instead of retyping them.
 */
export const ENCOUNTERS_LIST_PATH = '/encounters';
export const ENCOUNTER_NEW_PATH = '/encounters/new';

export function encounterEditPath(id: number): string {
  return `/encounters/${id}/edit`;
}

/**
 * Matches `/encounters/new` and `/encounters/:id/edit` as one route, so moving between them keeps
 * the page instead of building it again.
 */
export const encounterBuilderMatcher: UrlMatcher = segments => {
  const [feature, second, third] = segments;
  if (feature?.path !== 'encounters') return null;
  if (segments.length === 2 && second.path === 'new') return { consumed: segments };
  if (segments.length === 3 && third.path === 'edit') return { consumed: segments, posParams: { id: second } };
  return null;
};

export const encounterBuilderTitle: ResolveFn<string> = route =>
  route.paramMap.has('id') ? 'Edit Encounter' : 'Build an Encounter';

/** Add the run's id as the query parameter `fight` to open that fight. Without it, this offers to start one. */
export function encounterRunPath(id: number): string {
  return `/encounters/${id}/run`;
}
