import { describe, expect, it } from 'vitest';

import { buildMinions, buildRunAdversary, buildStatBlock } from '../../testing/build-fight';
import { renamedText } from './adversary-names';

const wolf = buildStatBlock({ id: 10, name: 'Wolf' });
const wolves = (count: number) =>
  Array.from({ length: count }, (_, index) => buildRunAdversary({ id: index + 1, adversary: wolf, displayOrder: index }));

describe('renamedText', () => {
  it.each([
    { count: 2, leaving: 1, says: 'Wolf 2 then becomes Wolf.' },
    { count: 3, leaving: 1, says: 'Wolf 2 and 3 then become 1 and 2.' },
    { count: 4, leaving: 2, says: 'Wolf 3 and 4 then become 2 and 3.' },
    { count: 3, leaving: 3, says: '' },
    { count: 1, leaving: 1, says: '' },
  ])('says what moves when number $leaving of $count leaves', ({ count, leaving, says }) => {
    expect(renamedText(wolves(count), leaving)).toBe(says);
  });

  it('keeps quiet about one of several Minions', () => {
    expect(renamedText([...buildMinions(1, 2), buildRunAdversary({ id: 3 })], 1)).toBe('');
  });
});
