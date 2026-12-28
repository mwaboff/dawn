import { Page } from '@playwright/test';

import { GM_ONLY, SECRET, expect, test } from './support/evening';
import { answerOf } from './support/answer';

test('a map with pins: a hidden one, one for a single player, and the GM points at a spot', async ({ evening }) => {
  const { gm, nora, sam, players } = evening;
  await evening.openGmJournal();
  await gm.tap('New page');
  await gm.tap('Map');
  await gm.page.locator('input[type=file]').first().setInputFiles({ name: 'coast.png', mimeType: 'image/png', buffer: await drawMap(gm.page) });
  await gm.page.getByRole('textbox', { name: 'Title' }).fill('The coast');
  await gm.tap('Add');

  const map = gm.page.getByRole('group', { name: 'The coast, map' });
  await gm.tap('Add a pin');
  await gm.tap(map, { x: 150, y: 150 });
  await gm.page.getByRole('textbox', { name: 'Label' }).fill(`${SECRET} cave`);
  await gm.tap('Save');
  await expect(gm.page.getByRole('button', { name: `${SECRET} cave, GM only` })).toBeVisible();

  await gm.tap('Who sees “The coast”: GM only');
  await gm.tap(/^Everyone/);
  await gm.page.keyboard.press('Escape');
  for (const player of players) {
    await evening.openJournal(player);
    await evening.tapPage(player, 'The coast');
    const picture = player.page.getByRole('img', { name: 'The coast' });
    await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(MAP.width);
    // Connected, so that they would hear of the pins that come now.
    await expect.poll(() => player.heardLive.join()).toContain('changed');
  }

  const [{ id }] = (await evening.gmIndex()).pages;
  expect((await evening.gmPage(id)).pins).toMatchObject([{ label: `${SECRET} cave`, audience: GM_ONLY }]);
  for (const pin of [{ x: 0.3, y: 0.7, label: `${SECRET} tunnel` }, { x: 0.7, y: 0.7, label: 'The well' }]) {
    await answerOf(gm.api.post(`${evening.api}/journal/gm/pages/${id}/pins`, { data: pin }));
  }
  await gm.tap('The well, GM only');
  await gm.tap('Who sees “The well”: GM only');
  await gm.tap(gm.page.getByRole('checkbox', { name: nora.name }));
  await expect(nora.page.getByRole('button', { name: 'The well' })).toBeVisible();
  await gm.page.keyboard.press('Escape');
  await gm.page.keyboard.press('Escape');

  await gm.tap('Show “The coast” on the table');
  for (const player of players) {
    // The map they have open is the one on the table, so only the other pages say so.
    await player.tap(/^Back to/);
    await player.tap(evening.onTheTable(player, 'The coast'));
  }
  await gm.tap(map, { x: 250, y: 100 });
  await gm.tap('Point here');
  for (const player of players) {
    await expect(player.page.getByText(/^GM points/)).toBeAttached();
    await expect.poll(() => player.heardLive.join()).toContain('"type":"ping"');
  }
  // The news of the well would have reached him before this.
  expect(sam.heard.filter(answer => answer.includes('The well'))).toEqual([]);

  // Goes with all that hangs on it: the picture, the pins, who has one, and its place on the table.
  await answerOf(gm.api.delete(`${evening.api}/journal/gm/pages/${id}`));
  for (const player of players) {
    await expect(player.page.getByRole('status').filter({ hasText: 'Nothing is on the table.' })).toBeAttached();
    await expect(player.page.getByRole('img', { name: 'The coast' })).toBeHidden();
  }
});

const MAP = { width: 640, height: 480 };

/** Some land in the sea, drawn by the browser, so that no picture has to lie in the repository. */
async function drawMap(page: Page): Promise<Buffer> {
  const address = await page.evaluate(({ width, height }) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = 'steelblue';
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = 'tan';
    pen.fillRect(width / 4, height / 4, width / 2, height / 2);
    return canvas.toDataURL('image/png');
  }, MAP);
  return Buffer.from(address.split(',')[1], 'base64');
}
