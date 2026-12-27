import { JournalAudience, JournalPlayer } from '../../../models/journal-api.model';

/** "GM only", "Everyone", "Tam Reed, Nim Ashe", from three on "3 characters". Characters, not their players. */
export function audienceWords(audience: JournalAudience, players: readonly JournalPlayer[]): string {
  if (audience.kind === 'ALL') return 'Everyone';
  const userIds = audience.kind === 'SOME' ? audience.userIds : [];
  // An id that is not among the players is of somebody who runs the campaign by now.
  const names = players
    .filter(({ userId }) => userIds.includes(userId))
    .flatMap(({ name, characterNames }) => (characterNames.length > 0 ? characterNames : [name]));
  if (names.length === 0) return 'GM only';
  return names.length < 3 ? names.join(', ') : `${names.length} characters`;
}
