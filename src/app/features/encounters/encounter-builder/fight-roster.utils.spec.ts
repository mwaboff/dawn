import { AdversaryData } from '../../../shared/components/adversary-card/adversary-card.model';
import {
  addCopies, changeCopy, inFight, removeCopies, removeCopy, stepDown, stepUp, toFightRows, undoRemovals,
} from './fight-roster.utils';
import { FightCopy } from './fight.model';

const wolf: AdversaryData = { id: 1, name: 'Dire Wolf', tier: 1, adversaryType: 'SKULK' };
const rat: AdversaryData = { id: 2, name: 'Giant Rat', tier: 1, adversaryType: 'MINION' };
const beetle: AdversaryData = { id: 3, name: 'Swarm Beetle', tier: 1, adversaryType: 'MINION' };

/** Wolves named by letter; "-" has no name. */
function wolves(names: string): FightCopy[] {
  return [...names].map((name, index) => ({
    localId: `${index}`, adversaryId: wolf.id, adversary: wolf, ...(name !== '-' && { label: name }),
  }));
}
const names = (roster: readonly FightCopy[]) => inFight(roster).map(copy => copy.label ?? '-').join('');

describe('removeCopies', () => {
  it.each([
    ['takes the last of copies without a name', '---', 1, '--'],
    ['leaves named copies while there are others', 'A-B', 1, 'AB'],
    ['takes the last named copy when only those are left', 'AB', 1, 'A'],
    ['takes no more than there are', 'A-', 5, ''],
  ])('%s', (_what, before, count, after) => {
    expect(names(removeCopies(wolves(before), wolf.id, count))).toBe(after);
  });

  it('counts a changed tier as something to keep', () => {
    const roster = changeCopy(wolves('--'), '1', { tierOverride: 3 });

    expect(inFight(removeCopies(roster, wolf.id, 1)).map(copy => copy.tierOverride)).toEqual([3]);
  });
});

describe('addCopies', () => {
  it('brings back what was taken out, the last one first, with its name', () => {
    const emptied = removeCopies(removeCopies(wolves('A-B'), wolf.id, 2), wolf.id, 1);

    const one = addCopies(emptied, wolf, 1);
    expect(names(one)).toBe('A');
    expect(names(addCopies(one, wolf, 1))).toBe('AB');
  });

  it('makes new copies once all are back', () => {
    const roster = addCopies(removeCopies(wolves('A'), wolf.id, 1), wolf, 3);

    expect(names(roster)).toBe('A--');
    expect(new Set(roster.map(copy => copy.localId)).size).toBe(3);
  });

  it('puts copies back in the order they had', () => {
    const before = wolves('A-B-');

    expect(addCopies(removeCopies(before, wolf.id, 4), wolf, 4)).toEqual(before);
  });
});

describe('undoRemovals', () => {
  it('brings back every copy of that adversary, and no other', () => {
    const roster = addCopies(wolves('AB'), rat, 1);
    const emptied = removeCopies(removeCopies(roster, wolf.id, 2), rat.id, 1);

    const undone = undoRemovals(emptied, wolf.id);

    expect(names(undone)).toBe('AB');
    expect(inFight(undone).some(copy => copy.adversaryId === rat.id)).toBe(false);
  });
});

describe('Undo after copies that were just added', () => {
  const undo = (roster: readonly FightCopy[]) => names(undoRemovals(roster, wolf.id));

  it('brings back what there was before them', () => {
    const roster = removeCopies(addCopies(wolves('----'), wolf, 1), wolf.id, 1);

    expect(undo(removeCopies(roster, wolf.id, 4))).toBe('----');
  });

  it('still brings back those that went last, so that no row disappears', () => {
    const three = addCopies([], wolf, 3);

    expect(undo(removeCopies(removeCopies(three, wolf.id, 2), wolf.id, 1))).toBe('-');
    expect(undo(removeCopies(three, wolf.id, 3))).toBe('---');
  });

  it('brings back one with a name', () => {
    const [first, second] = addCopies([], wolf, 2);
    const roster = changeCopy([first, second], second.localId, { label: 'B' });

    expect(undo(removeCopies(removeCopy(roster, second.localId), wolf.id, 1))).toBe('-B');
  });
});

describe('toFightRows', () => {
  it('makes one row per adversary, also where the copies are mixed up', () => {
    const roster = [...wolves('A'), ...addCopies([], rat, 1), { ...wolves('B')[0], localId: 'later' }];

    expect(toFightRows(roster, 4).map(row => [row.adversary.name, row.copies.length])).toEqual([
      ['Dire Wolf', 2], ['Giant Rat', 1],
    ]);
  });

  it('keeps a row in its place, at no cost, once all its copies are taken out', () => {
    const roster = removeCopies(addCopies(wolves('AB'), rat, 4), wolf.id, 2);

    const [first, second] = toFightRows(roster, 4);

    expect(first).toMatchObject({ copies: [], points: 0 });
    expect(first.removed).toHaveLength(2);
    expect(second.points).toBe(1);
  });

  it('gives a row no points when its type is hidden', () => {
    const hidden: AdversaryData = { id: 9, name: 'Content Not Available', restricted: true };

    expect(toFightRows(addCopies([], hidden, 1), 4)[0].points).toBeUndefined();
  });

  it('lets Minions of two kinds share a group', () => {
    const roster = addCopies(addCopies([], rat, 2), beetle, 2);

    expect(toFightRows(roster, 4).map(row => row.points)).toEqual([1, 0]);
  });
});

describe('one press of + or −', () => {
  const row = (adversary: AdversaryData, count: number) => toFightRows(addCopies([], adversary, count), 4)[0];

  it('is one for most adversaries', () => {
    expect([stepUp(row(wolf, 2), 4), stepDown(row(wolf, 2), 4)]).toEqual([1, 1]);
  });

  it.each([[4, 4, 4], [6, 2, 2], [3, 1, 3], [1, 3, 1]])(
    'completes or empties a group of Minions: with %d, + adds %d and − takes %d', (count, up, down) => {
      expect([stepUp(row(rat, count), 4), stepDown(row(rat, count), 4)]).toEqual([up, down]);
    },
  );
});
