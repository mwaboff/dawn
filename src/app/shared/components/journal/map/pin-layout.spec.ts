import { describe, expect, it } from 'vitest';

import { PinToLayOut, layOutPins } from './pin-layout';

const label = { width: 100, height: 24 };
const pin = (id: string, x: number, y: number, more: Partial<PinToLayOut> = {}): PinToLayOut => ({ id, x, y, label, ...more });
const sheet = (width: number) => [{ width, height: width }, { width: width * 1.12, height: width * 1.12 }];

describe('layOutPins', () => {
  it('puts a label below its sign if there is room', () => {
    expect(layOutPins([pin('inn', .5, .5)], sheet(1000)).get('inn')).toEqual({ isDot: false, side: 'below' });
  });

  it('puts it elsewhere where another pin or the edge of the map is in the way', () => {
    const looks = layOutPins([pin('inn', .5, .5), pin('ford', .5, .54, { label: undefined }), pin('gate', .5, .98), pin('tower', .02, .02)], sheet(1000));

    expect(looks.get('inn')!.side).toBe('above');
    expect(looks.get('gate')!.side).toBe('above');
    expect(looks.get('tower')!.side).toBe('right');
  });

  it('keeps a label back that finds no room, until the map is closer', () => {
    const crowd = [pin('a', .5, .5), pin('b', .54, .5), pin('c', .46, .5), pin('d', .5, .55), pin('e', .5, .45)];

    expect([...layOutPins(crowd, sheet(1000)).values()].filter(({ side }) => side).length).toBeLessThan(5);
    expect([...layOutPins(crowd, sheet(4000)).values()].every(({ side }) => side !== null)).toBe(true);
  });

  it('shrinks a pin to a dot where another one stands already', () => {
    const near = [pin('first', .5, .5), pin('second', .51, .5)];

    expect(layOutPins(near, sheet(1000)).get('first')!.isDot).toBe(false);
    expect(layOutPins(near, sheet(1000)).get('second')).toEqual({ isDot: true, side: null });
    expect(layOutPins(near, sheet(5000)).get('second')!.isDot).toBe(false);
  });

  it('leaves a label on its side as long as it fits there', () => {
    const before = new Map([['inn', { isDot: false, side: 'left' as const }]]);
    expect(layOutPins([pin('inn', .5, .5)], sheet(1000), before).get('inn')!.side).toBe('left');
  });

  it('covers nothing with 200 pins, at both ends of what it was asked for', () => {
    const places = Array.from({ length: 200 }, (_, i) => pin(`${i}`, ((i * 37) % 101) / 101, ((i * 61) % 97) / 97));
    const sheets = sheet(1500);
    const looks = layOutPins(places, sheets);
    for (const { width, height } of sheets) {
      const boxes = places.flatMap(({ id, x, y }) => {
        const { isDot, side } = looks.get(id)!;
        const [middleX, middleY] = [x * width, y * height];
        const sign = isDot ? [] : [[middleX - 16, middleY - 16, middleX + 16, middleY + 16]];
        const start = { below: [-50, 20], above: [-50, -44], right: [20, -12], left: [-120, -12] };
        return side ? [...sign, [middleX + start[side][0], middleY + start[side][1], middleX + start[side][0] + 100, middleY + start[side][1] + 24]] : sign;
      });
      const covered = boxes.filter((a, i) => boxes.some((b, j) => i < j && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]));
      expect(covered).toEqual([]);
    }
  });
});
