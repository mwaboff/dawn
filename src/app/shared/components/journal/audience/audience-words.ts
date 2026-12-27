import { JournalAudience, JournalPlayer } from '../../../models/journal-api.model';
import { joinNames } from '../../../utils/text.utils';

/** Whom a player is known as: their characters, or their own name while they have none. */
export function namesOf({ name, characterNames }: JournalPlayer): readonly string[] {
  return characterNames.length > 0 ? characterNames : [name];
}

/** "GM only", "Everyone", "Tam Reed, Nim Ashe", from three on "3 characters". Characters, not their players. */
export function audienceWords(audience: JournalAudience, players: readonly JournalPlayer[]): string {
  return inWords(audience, players, names => names.join(', '));
}

/** The same, to begin a sentence with: "Tam Reed and Nim Ashe". */
export function readersInSentence(audience: JournalAudience, players: readonly JournalPlayer[]): string {
  return inWords(audience, players, joinNames);
}

/** "Tam Reed has", "Tam Reed and Nim Ashe have", "Everyone has", to begin a sentence with. */
export function readersHave(audience: JournalAudience, players: readonly JournalPlayer[], between = ''): string {
  const isOne = audience.kind === 'ALL' || (audience.kind === 'SOME'
    && players.filter(({ userId }) => audience.userIds.includes(userId)).flatMap(namesOf).length === 1);
  return `${readersInSentence(audience, players)} ${between}${isOne ? 'has' : 'have'}`;
}

function inWords(audience: JournalAudience, players: readonly JournalPlayer[], join: (names: string[]) => string): string {
  if (audience.kind === 'ALL') return 'Everyone';
  const userIds = audience.kind === 'SOME' ? audience.userIds : [];
  // An id that is not among the players is of somebody who runs the campaign by now.
  const names = players.filter(({ userId }) => userIds.includes(userId)).flatMap(namesOf);
  if (names.length === 0) return 'GM only';
  return names.length < 3 ? join(names) : `${names.length} characters`;
}
