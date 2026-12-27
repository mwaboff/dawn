import { describe, expect, it } from 'vitest';

import { filledWith, moved, resized, wholePicture, zoomedAt } from './zoom';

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

  it('fills the area with the middle of the picture', () => {
    const filled = filledWith(map, area);

    expect(filled.scale * map.height).toBeCloseTo(800);
    expect(filled.x).toBeCloseTo((400 - filled.scale * map.width) / 2);
    expect(filled.y).toBe(0);
  });

  it('shows enough of a very long picture, even if it doesn’t fill the area', () => {
    const long = { width: 4000, height: 400 };
    expect(filledWith(long, area).scale).toBeCloseTo(wholePicture(long, area).scale * 3);
  });

  it('keeps the same spot in the middle when the area has another size', () => {
    const closer = zoomedAt(whole, 6, { x: 200, y: 400 }, map, area);
    const turned = { width: 800, height: 400 };
    const after = resized(closer, area, map, turned);

    expect(after.scale).toBe(closer.scale);
    expect(400 - after.x).toBeCloseTo(200 - closer.x);
    expect(200 - after.y).toBeCloseTo(400 - closer.y);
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

  it('can be moved up by as much as something else covers, and stays where it is until then', () => {
    const half = { ...area, covered: 400 };
    const filled = filledWith(map, area);
    expect(filledWith(map, half)).toEqual(filled);
    expect(moved(filled, { x: 0, y: -9999 }, map, half).y).toBe(-400);
    expect(moved(whole, { x: 0, y: -9999 }, map, half).y).toBeCloseTo(whole.y - 400);
    expect(moved(filled, { x: 0, y: 9999 }, map, half).y).toBe(0);
  });
});
