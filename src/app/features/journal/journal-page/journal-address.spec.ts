import { describe, expect, it } from 'vitest';

import { JournalSpot } from '../../../shared/components/journal/journal-place';
import { addressOf, spotAt } from './journal-address';

describe('the address of a place in the Journal', () => {
  it.each<JournalSpot>([
    { kind: 'start' }, { kind: 'section', section: 'people' }, { kind: 'page', pageId: 'silas' }, { kind: 'table' },
  ])('leads back to it: $kind', spot => {
    expect(spotAt(addressOf(spot))).toEqual(spot);
  });

  it('says nothing of the words that were searched for', () => {
    expect(addressOf({ kind: 'search', words: 'the traitor' })).toEqual({ view: 'search' });
  });

  it.each([{ section: 'toString' }, { view: 'notes' }, { page: '' }, { page: ['a', 'b'] }])('is the start for %j', params => {
    expect(spotAt(params)).toEqual({ kind: 'start' });
  });
});
