import { SECRET, expect, test } from './support/evening';

test('a page reaches the players when the GM gives it, without its hidden part, and goes when it is taken back', async ({ evening }) => {
  const { gm, nora } = evening;
  await evening.openJournal(nora);
  await evening.expectEmptyJournal(nora);

  await evening.openGmJournal();
  await gm.tap('New page');
  await gm.tap('Person');
  const headings = gm.page.getByRole('textbox', { name: 'Heading', exact: true });
  const texts = gm.page.getByRole('textbox', { name: /^Text/ });
  await gm.page.getByRole('textbox', { name: 'Title' }).fill('Silas');
  await headings.fill('At the inn');
  await texts.fill('He pours a good cider.');
  await gm.tap('Add a part');
  await headings.last().fill(`${SECRET} heading`);
  await texts.last().fill(`${SECRET} text`);
  await gm.tap(`Who sees ${SECRET} heading: GM only`);
  await gm.tap('Always GM only');
  await gm.page.keyboard.press('Escape');
  await gm.tap('Save');

  await gm.tap('Who sees “Silas”: GM only');
  await gm.tap(/^Everyone/);
  await expect(gm.page.getByRole('button', { name: 'Who sees “Silas”: Everyone' })).toBeVisible();

  // Not a reload: it comes by the live connection.
  await evening.tapPage(nora, 'Silas');
  await expect(nora.page.getByText('He pours a good cider.')).toBeVisible();

  await gm.tap('Who sees “Silas”: Everyone');
  await gm.tap('GM only');
  await expect(nora.page.getByText('He pours a good cider.')).toBeHidden();
  await nora.page.reload();
  await evening.expectEmptyJournal(nora);
});
