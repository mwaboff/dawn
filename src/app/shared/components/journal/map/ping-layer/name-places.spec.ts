import { describe, expect, it } from 'vitest';

import { NamePlaces, NameToPlace, placeNames } from './name-places';

const box = { width: 400, height: 700 };
const name = { width: 80, height: 24 };
const spot = (id: number, x: number, y: number): NameToPlace => ({ id, x, y, name });
const [ABOVE, BELOW] = [-44, 20];
const tops = (spots: NameToPlace[], before?: NamePlaces) => [...placeNames(spots, box, before).values()];

describe('placeNames', () => {
  it('puts a name above its spot, or below it at the upper edge', () => {
    expect(tops([spot(1, 200, 300)])).toEqual([ABOVE]);
    expect(tops([spot(1, 200, 30)])).toEqual([BELOW]);
  });

  it('puts a name that would lie on an earlier one below', () => {
    expect(tops([spot(1, 200, 300), spot(2, 215, 315)])).toEqual([ABOVE, BELOW]);
    expect(tops([spot(1, 200, 300), spot(2, 300, 300)])).toEqual([ABOVE, ABOVE]);
    expect(tops([spot(1, 200, 300), spot(2, 200, 330)])).toEqual([ABOVE, ABOVE]);
  });

  it.each([['upper', 10], ['lower', 690]])('lets two people be read at the %s edge too', (_, y) => {
    const [first, second] = tops([spot(1, 200, y), spot(2, 210, y)]);

    expect(Math.abs(first - second)).toBeGreaterThanOrEqual(name.height);
    for (const top of [first, second]) {
      expect(y + top).toBeGreaterThanOrEqual(0);
      expect(y + top + name.height).toBeLessThanOrEqual(box.height);
    }
  });

  it('knows that a name is pushed inwards at the sides', () => {
    // Ends at 380 and begins at 370, though the spots are 75 px apart.
    expect(tops([spot(1, 315, 300), spot(2, 390, 300)])).toEqual([ABOVE, BELOW]);
  });

  it('leaves a name where it is when the other one goes', () => {
    const before = placeNames([spot(1, 200, 300), spot(2, 210, 300)], box);
    expect(tops([spot(2, 210, 300)], before)).toEqual([BELOW]);
  });
});
