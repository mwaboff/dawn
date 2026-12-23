import { describe, expect, it } from 'vitest';
import { matchSearch, searchFields } from './bestiary-search.utils';

const fields = searchFields({
  id: 1,
  name: 'Storm Harrier',
  adversaryType: 'RANGED',
  attackRange: 'VERY_FAR',
  weaponName: 'Longbow',
  features: [{ name: 'Flight', description: 'The Harrier moves through the open air while flying and never touches the ground unless it wants to.' }],
  description: 'A spider with wings.',
  motivesAndTactics: 'Circle, swoop',
});
const match = (...words: string[]) => matchSearch(fields, words);

describe('matchSearch', () => {
  it('needs no explanation for what the row shows', () => {
    expect(match('harr')).toEqual({ rank: 0, foundIn: undefined });
    expect(match('ranged')).toEqual({ rank: 1, foundIn: undefined });
    expect(match('very', 'far')).toEqual({ rank: 1, foundIn: undefined });
  });

  it('names the weapon or feature it found', () => {
    expect(match('bow')).toEqual({ rank: 1, foundIn: 'Longbow' });
    expect(match('flight')).toEqual({ rank: 1, foundIn: 'Flight' });
  });

  it('quotes the words around it in a text, cut between words', () => {
    expect(match('flying')).toEqual({ rank: 2, foundIn: 'Flight: …the open air while flying and never touches the ground unless it…' });
    expect(match('spider')).toEqual({ rank: 2, foundIn: 'A spider with wings.' });
    expect(match('swoop')).toEqual({ rank: 2, foundIn: 'Circle, swoop' });
  });

  it('needs every word, and ranks by the furthest', () => {
    expect(match('storm', 'bow')).toEqual({ rank: 1, foundIn: 'Longbow' });
    expect(match('bow', 'spider')).toEqual({ rank: 2, foundIn: 'Longbow, A spider with wings.' });
    expect(match('storm', 'dragon')).toBeNull();
  });

  it('copes with an adversary that has only a name', () => {
    expect(matchSearch(searchFields({ id: 2, name: 'Rat' }), ['bite'])).toBeNull();
  });
});
