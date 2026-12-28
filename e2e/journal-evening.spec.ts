import { EVERYONE, GM_ONLY, SECRET, expect, test } from './support/evening';

const GM_PAGES = '**/api/dh/campaigns/*/journal/gm/pages/*';

test('what a GM has typed survives a server that is away, and a closed page', async ({ evening }) => {
  const { gm } = evening;
  const { id } = await evening.addPage({ kind: 'PLACE', title: 'Highwater', parts: [{ text: 'A dry harbor.' }] });
  await evening.openGmPage('Places', 'Highwater');
  await gm.tap('Edit');
  await gm.page.getByRole('textbox', { name: 'Text', exact: true }).fill('The tide came back.');

  await gm.page.route(GM_PAGES, route => route.abort());
  gm.expectFaults(/ERR_FAILED/);
  await gm.tap('Save');
  await expect(gm.page.getByText('Couldn’t save this page')).toBeVisible();
  await gm.page.unroute(GM_PAGES);

  // The browser's Back asks, too, before it goes to the page itself.
  await gm.page.goBack();
  await gm.tap('Keep writing');
  await expect(gm.page.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue('The tide came back.');

  // The browser asks whether to leave.
  gm.page.once('dialog', dialog => dialog.accept());
  await gm.page.goto('/campaigns');
  await evening.openGmJournal();
  await expect(gm.page.getByText('Your changes to “Highwater” aren’t saved.')).toBeVisible();
  await gm.tap('Continue');
  await gm.tap('Save');
  await expect(gm.page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  expect(textsOf((await evening.gmPage(id)).parts)).toEqual(['The tide came back.']);
});

test('the browser’s Back leads through the Journal, and only then out of the GM screen', async ({ evening }) => {
  const { gm, campaignId } = evening;
  const { page } = gm;
  await evening.addPage({ kind: 'PLACE', title: 'Highwater', parts: [{ text: 'A dry harbor.' }] });
  await page.goto(`/campaign/${campaignId}`);
  await gm.tap(page.getByRole('link', { name: 'Journal', exact: true }));
  await gm.tap('Places');
  await gm.tap(evening.gmList.getByRole('button', { name: 'Highwater' }));
  await expect(page.getByText('A dry harbor.')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Places' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Places' })).toBeHidden();

  // The rules make the Journal so narrow that it shows one thing at a time, here what was beside the list.
  await gm.tap('New page');
  await gm.tap('Place');
  await gm.tap('Look up a rule');
  await expect(page.getByRole('searchbox', { name: 'Search the rules' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Back to Journal' })).toBeVisible();
  await expect(page).toHaveURL(/gm-screen/);
  await page.goBack();
  await expect(page.getByRole('button', { name: 'New page' })).toBeVisible();
  await expect(page).toHaveURL(/gm-screen/);
  await page.goBack();
  await expect(page).toHaveURL(`/campaign/${campaignId}`);
});

test('a save stops when the page has other readers than the GM saw, and nothing gets out', async ({ evening }) => {
  const { gm, nora } = evening;
  const { id } = await evening.addPage({ kind: 'PERSON', title: 'Silas', parts: [{ text: 'A host.' }] });
  await evening.openGmPage('People', 'Silas');
  await gm.tap('Edit');
  const text = gm.page.getByRole('textbox', { name: 'Text', exact: true });
  await text.fill(`${SECRET}: he is the traitor.`);

  // From now on this screen loads nothing new, so it doesn't know that the GM gives the page to everyone on their phone.
  await gm.page.route('**/journal/**', async route => {
    if (route.request().method() !== 'GET') await route.continue();
  });
  await evening.give(id, EVERYONE);
  gm.expectFaults(/\b409\b/);
  await gm.tap('Save');
  await expect(gm.page.getByText('Not saved: who can see this page has changed.')).toBeVisible();
  await expect(text).toHaveValue(`${SECRET}: he is the traitor.`);

  await evening.openJournal(nora, id);
  await expect(nora.page.getByText('A host.')).toBeVisible();
});

test('a page is only shared with the text that the GM saw', async ({ evening }) => {
  const { gm, nora } = evening;
  const { id } = await evening.addPage({ kind: 'PERSON', title: 'Silas', parts: [{ text: 'A host.' }] });
  await evening.openGmPage('People', 'Silas');

  // This screen loads nothing new until the GM shares the page, so it doesn't know what they write on their phone.
  let isBehind = true;
  await gm.page.route('**/journal/**', async route => {
    if (route.request().method() !== 'GET') isBehind = false;
    if (!isBehind) await route.continue();
  });
  await evening.write(id, `${SECRET}: he is the traitor.`);
  gm.expectFaults(/\b409\b/);
  await gm.tap('Who sees “Silas”: GM only');
  await gm.tap(/^Everyone/);
  await expect(gm.page.getByText('Not shared: this has changed in the meantime. Check it, then share again.')).toBeVisible();
  await expect(gm.page.getByText('he is the traitor.')).toBeVisible();
  await evening.openJournal(nora);
  await evening.expectEmptyJournal(nora);

  await gm.tap('Who sees “Silas”: GM only');
  await gm.tap(/^Everyone/);
  await expect(gm.page.getByText('Everyone can see “Silas” now.')).toBeVisible();
});

test('a page on the table comes to everyone and goes again', async ({ evening }) => {
  const { gm, players } = evening;
  await evening.addPage({ kind: 'PERSON', title: 'Silas', parts: [{ text: 'A host.' }, { heading: SECRET, text: SECRET, audience: GM_ONLY }] });
  for (const player of players) await evening.openJournal(player);
  await evening.openGmPage('People', 'Silas');
  await gm.tap('Show “Silas” on the table');
  await gm.tap('Share with everyone and show');

  for (const player of players) {
    await player.tap(evening.onTheTable(player, 'Silas'));
    await expect(player.page.getByText('A host.')).toBeVisible();
    // Whoever saw it there has seen the page.
    await expect.poll(() => evening.hasNews(player)).toBe(false);
  }
  await gm.tap(gm.page.getByRole('button', { name: 'Stop showing Silas', exact: true }).first());
  for (const player of players) await expect(player.page.getByText('A host.')).toBeHidden();
});

test('a page that is taken back goes from the screen, also when one answer is lost on the way', async ({ evening }) => {
  const { nora } = evening;
  const { id } = await evening.addPage({ kind: 'PERSON', title: 'Silas', parts: [{ text: 'A host.' }] });
  await evening.give(id, EVERYONE);
  await evening.openJournal(nora, id);
  await expect(nora.page.getByText('A host.')).toBeVisible();

  // Once the page isn't news any more, nothing else asks for the lists.
  await expect.poll(() => evening.hasNews(nora)).toBe(false);
  await nora.page.reload();
  await expect(nora.page.getByText('A host.')).toBeVisible();

  let requests = 0;
  nora.expectFaults(/ERR_FAILED/);
  await nora.page.route(`**${evening.api}/journal`, route => (++requests === 1 ? route.abort() : route.continue()));
  await evening.give(id, GM_ONLY);
  // After the lost answer it asks again within ten seconds.
  await expect(nora.page.getByText('A host.')).toBeHidden();
  expect(requests).toBeGreaterThan(1);
});

test('an evening: lines, a note that the players read while it is written, and the recap', async ({ evening }) => {
  const { gm, nora } = evening;
  await evening.openJournal(nora);
  await evening.openGmJournal();
  await gm.tap('Start session 1');
  const line = gm.page.getByRole('textbox', { name: 'Write a line' });
  await line.fill(`${SECRET}: the ferryman lies.`);
  await gm.tap('GM only');
  await line.fill('The river runs backwards.');
  await gm.tap('Everyone');
  await evening.tapPage(nora, 'Session 1');
  await expect(nora.page.getByText('The river runs backwards.')).toBeVisible();

  await line.focus();
  await gm.tap('Write live for everyone');
  const liveNote = gm.page.getByRole('textbox', { name: 'Write live for everyone' });
  // Lines that were sent don't come back into it.
  await liveNote.pressSequentially('Two', { delay: 60 });
  for (const keys of ['Control+Z', 'Control+Z', 'Control+Z', 'Control+Y']) await liveNote.press(keys);
  await expect(liveNote).toHaveValue('');
  await liveNote.pressSequentially('Three bells', { delay: 60 });
  await expect(nora.page.getByText('Three bells')).toBeVisible();
  await expect.poll(() => nora.heardLive.join()).toContain('Three bells');
  await liveNote.pressSequentially(' in the fog', { delay: 60 });
  await expect(nora.page.getByText('Three bells in the fog')).toBeVisible();
  await gm.tap('Done');
  await gm.tap('Undo');
  await expect(nora.page.getByText('Three bells')).toBeHidden();

  const { id } = await evening.addPage({ kind: 'PLACE', title: 'The ferry' });
  await evening.putOnTable(id);
  await expect(evening.onTheTable(nora, 'The ferry')).toBeVisible();
  await gm.tap('End session');
  await gm.page.getByRole('textbox', { name: 'Text', exact: true }).fill('You crossed the river.');
  await gm.tap('Save and end session');
  await expect(gm.page.getByText('The recap is GM only.')).toBeVisible();
  await expect(nora.page.getByText('Lines from the evening')).toBeVisible();
  await expect(nora.page.getByText('You crossed the river.')).toBeHidden();
  await gm.tap('Share with everyone');
  await expect(nora.page.getByText('You crossed the river.')).toBeVisible();
  // The evening is over, so nothing lies on the table any more.
  await expect(evening.onTheTable(nora, 'The ferry')).toBeHidden();

  const { pages } = await evening.gmIndex();
  const { session, lines } = await evening.gmPage(pages[0].id);
  expect(session.running).toBe(false);
  expect(textsOf(lines)).toEqual([`${SECRET}: the ferryman lies.`, 'The river runs backwards.', 'Three bells in the fog']);
});

function textsOf(parts: { text: string }[]): string[] {
  return parts.map(({ text }) => text);
}
