import { describe, expect, it } from 'vitest';

import { moved, wholePicture, zoomedAt } from './zoom';

const area = { width: 400, height: 800 };
const map = { width: 3000, height: 2000 };

describe('zoom', () => {
  const whole = wholePicture(map, area);

  it('begins with all of the picture in the middle', () => {
    expect(whole.x).toBe(0);
    expect(whole.scale * map.width).toBeCloseTo(400);
    expect(whole.y).toBeCloseTo((800 - whole.scale * map.height) / 2);
  });

  it('keeps what is under the finger where it is', () => {
    const at = { x: 100, y: 400 };
    const before = { x: (at.x - whole.x) / whole.scale, y: (at.y - whole.y) / whole.scale };
    const closer = zoomedAt(whole, 6, at, map, area);

    expect((at.x - closer.x) / closer.scale).toBeCloseTo(before.x);
    expect((at.y - closer.y) / closer.scale).toBeCloseTo(before.y);
  });

  it('goes no farther than all of it, and close enough for small writing', () => {
    expect(zoomedAt(whole, 0.1, { x: 0, y: 0 }, map, area)).toEqual(whole);
    expect(zoomedAt(whole, 1000, { x: 0, y: 0 }, map, area).scale).toBe(2);
  });

  it('brings a small picture four times closer', () => {
    const small = { width: 100, height: 100 };
    expect(zoomedAt(wholePicture(small, area), 1000, { x: 0, y: 0 }, small, area).scale).toBe(16);
  });

  it('opens no gap at an edge', () => {
    const closer = zoomedAt(whole, 6, { x: 200, y: 400 }, map, area);

    expect(moved(closer, { x: 9999, y: 9999 }, map, area)).toMatchObject({ x: 0, y: 0 });
    expect(moved(closer, { x: -9999, y: 0 }, map, area).x).toBeCloseTo(400 - map.width * closer.scale);
  });
});
