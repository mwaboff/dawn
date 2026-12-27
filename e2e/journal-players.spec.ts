import { SECRET, expect, test } from './support/evening';

test('a part for one player opens the page for her alone, and leaving the campaign closes the Journal', async ({ evening }) => {
  const { gm, nora, sam } = evening;
  await evening.addPage({
    kind: 'PERSON', title: 'Mr. Tully',
    parts: [{ heading: 'His debt', text: `He owes ${SECRET} money.` }, { heading: 'A nod', text: 'He knew your name.' }],
  });
  await evening.openJournal(nora);
  await evening.openJournal(sam);
  await evening.openGmPage('People', 'Mr. Tully');
  // The GM's screen hears of a page made on their phone.
  await evening.addPage({ kind: 'PLACE', title: 'Highwater' });
  await expect(evening.gmList.getByRole('button', { name: 'Places' })).toBeVisible();
  await expect.poll(() => gm.heardLive.join()).toContain('changed');

  await gm.tap(/^Who sees “A nod”/);
  await gm.tap(gm.page.getByRole('checkbox', { name: nora.name }));

  await evening.tapPage(nora, 'Mr. Tully');
  await expect(nora.page.getByText('He knew your name.')).toBeVisible();
  await evening.expectEmptyJournal(sam);
  expect(sam.heard.join()).not.toContain('Tully');

  // Removed while she reads.
  nora.expectFaults(/\b40[34]\b/);
  expect((await gm.api.delete(`${evening.api}/players/${nora.id}`)).ok()).toBe(true);
  await expect(nora.page.getByText('This Journal isn’t open to you any more.')).toBeVisible();
  await expect(nora.page.getByText('He knew your name.')).toBeHidden();
});
