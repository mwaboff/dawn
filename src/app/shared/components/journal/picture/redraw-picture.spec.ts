import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DRAWN, Drawing, stubDrawing } from '../../../testing/picture-drawing';
import { redrawPicture } from './redraw-picture';

describe('redrawPicture', () => {
  let drawing: Drawing;
  const photo = new File(['a photo'], 'photo.jpg', { type: 'image/jpeg' });

  beforeEach(() => (drawing = stubDrawing()));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('draws a picture again that is small enough already', async () => {
    drawing.image = { width: 300, height: 200 };
    const { large, small } = await redrawPicture(photo);

    expect(await large.text()).toContain(DRAWN);
    expect(await small.text()).toContain(DRAWN);
    expect(drawing.made).toEqual([{ width: 300, height: 200, quality: 0.85 }, { width: 300, height: 200, quality: 0.85 }]);
  });

  it('keeps the shape, and as much of a large map as its small writing needs', async () => {
    drawing.image = { width: 6000, height: 4500 };
    await redrawPicture(photo);

    expect(drawing.made).toMatchObject([{ width: 3000, height: 2250 }, { width: 400, height: 300 }]);
  });

  it('leaves at least a line of a very long one', async () => {
    drawing.image = { width: 9000, height: 3 };
    await redrawPicture(photo);

    expect(drawing.made).toMatchObject([{ width: 3000, height: 1 }, { width: 400, height: 1 }]);
  });

  it('takes a lower quality for a file that is too large, and then a smaller picture', async () => {
    drawing.image = { width: 3000, height: 3000 };
    drawing.bytes = (width, _, quality) => (width > 2500 ? 2 * 1024 * 1024 : width > 400 && quality > 0.8 ? 1024 * 1024 + 1 : 1000);
    const { large } = await redrawPicture(photo);

    expect(large.size).toBe(1000);
    expect(drawing.made.slice(0, 4)).toEqual([
      { width: 3000, height: 3000, quality: 0.85 }, { width: 3000, height: 3000, quality: 0.7 },
      { width: 2400, height: 2400, quality: 0.85 }, { width: 2400, height: 2400, quality: 0.7 },
    ]);
  });

  it.each([
    ['notPicture', new File(['text'], 'notes.txt', { type: 'text/plain' })],
    ['unreadable', new File(['text'], 'broken.png', { type: 'image/png' })],
    ['phonePhoto', new File(['\0\0\0\u0018ftypheic'], 'photo.heic')],
  ])('says why it can\'t open a file: %s', async (reason, file) => {
    drawing.image = null;

    await expect(redrawPicture(file)).rejects.toMatchObject({ reason });
    expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
  });

  it('puts a dark ground under what is transparent', async () => {
    await redrawPicture(photo);

    expect(drawing.steps.slice(0, 3)).toEqual(['#1a1412', 'fill', 'draw']);
  });
});
