import { expect, test } from './support/evening';
import { answerOf } from './support/answer';

const TRAITS = ['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge'];
const SHEET = {
  name: 'Tamsin Reed', level: 1, evasion: 10, gold: 1, hopeMax: 6, hopeMarked: 2,
  armorMax: 3, armorMarked: 0, hitPointMax: 6, hitPointMarked: 0, stressMax: 6, stressMarked: 0,
  majorDamageThreshold: 6, severeDamageThreshold: 12,
  ...Object.fromEntries(TRAITS.flatMap(trait => [[`${trait}Modifier`, 0], [`${trait}Marked`, false]])),
};

test('the pages of an evening open for GM and player, and what they change is kept', async ({ evening }) => {
  const { gm, nora, campaignId } = evening;
  const { id } = await answerOf(nora.api.post('/api/dh/character-sheets', { data: SHEET }));
  await answerOf(nora.api.post(`${evening.api}/character-sheets/${id}/submit`));
  await answerOf(gm.api.post(`${evening.api}/character-sheets/${id}/approve`));

  await gm.page.goto(`/campaign/${campaignId}`);
  await expect(gm.page.getByText('Tamsin Reed').first()).toBeVisible();
  await gm.tap(gm.page.getByRole('link', { name: 'GM Screen', exact: true }));
  await gm.tap('Gain a Fear');
  const tab = (name: string) => gm.page.getByRole('tab', { name });
  const panel = (name: string) => gm.page.getByRole('tabpanel', { name });
  await gm.tap(tab('Rules'));
  await expect(panel('Rules').getByRole('searchbox', { name: 'Search the rules' })).toBeVisible();
  await gm.tap(tab('Fight'));
  await expect(panel('Fight').getByRole('heading', { name: 'Choose an encounter' })).toBeVisible();
  await gm.tap(tab('Journal'));
  await expect(panel('Journal').getByRole('button', { name: 'New page' })).toBeVisible();
  await gm.page.reload();
  // Only possible with a Fear, and a new campaign has none.
  await expect(gm.page.getByRole('button', { name: 'Spend a Fear' })).toBeEnabled();

  await nora.page.goto(`/character/${id}`);
  await nora.tap(/^Add 1 gold/);
  await expect.poll(async () => (await answerOf(nora.api.get(`/api/dh/character-sheets/${id}`))).gold).toBe(2);
  await nora.tap(nora.page.getByRole('link', { name: 'Journal' }));
  await expect(nora.page).toHaveURL(new RegExp(`/campaign/${campaignId}/journal`));
});
