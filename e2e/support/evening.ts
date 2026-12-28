import { Locator, expect, test as base } from '@playwright/test';

import { answerOf } from './answer';
import { Person } from './person';

/**
 * Stands in every text that no player may ever get. After each test the evening looks for it in all that the players'
 * browsers have heard, so a test only has to write it somewhere hidden and to show that the rest did arrive.
 */
export const SECRET = 'SECRET';

export const GM_ONLY = { kind: 'GM' };
export const EVERYONE = { kind: 'ALL' };

/** A campaign with a GM and two players, and what a test does with it that isn't what it is about. */
export class Evening {
  constructor(readonly campaignId: number, readonly gm: Person, readonly nora: Person, readonly sam: Person) {}

  get everybody(): Person[] {
    return [this.gm, ...this.players];
  }

  get players(): Person[] {
    return [this.nora, this.sam];
  }

  get api(): string {
    return `/api/dh/campaigns/${this.campaignId}`;
  }

  /** The tab "Journal" of the GM screen. */
  async openGmJournal(): Promise<void> {
    await this.gm.page.goto(`/campaign/${this.campaignId}/gm-screen?tab=journal`);
  }

  /** A page on the GM screen, from the list beside it. */
  async openGmPage(section: string, title: string): Promise<void> {
    const { gm } = this;
    await this.openGmJournal();
    await gm.tap(section);
    await gm.tap(this.gmList.getByRole('button', { name: title }));
    await expect(gm.page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  }

  /** What the Journal has, beside the page that is open. */
  get gmList(): Locator {
    return this.gm.page.getByRole('navigation', { name: 'Journal' });
  }

  async openJournal(player: Person, pageId?: string): Promise<void> {
    await player.page.goto(`/campaign/${this.campaignId}/journal${pageId ? `?page=${pageId}` : ''}`);
  }

  /** Taps a page in a player's list, once it is there. */
  async tapPage(player: Person, title: string): Promise<void> {
    await player.tap(player.page.getByRole('button', { name: title }).first());
  }

  /** Where a player on a phone sees what is on the table, and opens it. */
  onTheTable(player: Person, title: string): Locator {
    return player.page.getByRole('button', { name: `On the table ${title}` });
  }

  async hasNews(player: Person): Promise<boolean> {
    return (await answerOf(player.api.get(`${this.api}/journal/status`))).hasNews;
  }

  async expectEmptyJournal(player: Person): Promise<void> {
    await expect(player.page.getByText('Your GM hasn’t shared anything yet.')).toBeVisible();
  }

  /** On the GM's other device, as far as the open screens know. */
  async addPage(page: object) {
    return answerOf(this.gm.api.post(`${this.api}/journal/gm/pages`, { data: page }));
  }

  async gmIndex() {
    return answerOf(this.gm.api.get(`${this.api}/journal/gm`));
  }

  async gmPage(id: string) {
    return answerOf(this.gm.api.get(`${this.api}/journal/gm/pages/${id}`));
  }

  async write(id: string, text: string) {
    const { version, readers, kind, title, parts } = await this.gmPage(id);
    return answerOf(this.gm.api.put(`${this.api}/journal/gm/pages/${id}`, { data: { version, readers, kind, title, parts: [{ id: parts[0].id, text }] } }));
  }

  async give(id: string, audience: object) {
    return answerOf(this.gm.api.put(`${this.api}/journal/gm/audience`, { data: { type: 'PAGE', id, audience, seen: await this.seenOn(id) } }));
  }

  /** Everyone gets the page with it. */
  async putOnTable(id: string) {
    return answerOf(this.gm.api.put(`${this.api}/journal/gm/table`, { data: { pageId: id, share: true, seen: await this.seenOn(id) } }));
  }

  /** The other device has just loaded the page. */
  private async seenOn(id: string): Promise<Record<string, string>> {
    const page = await this.gmPage(id);
    return Object.fromEntries([page, ...page.parts, ...page.lines, ...page.pins].map(thing => [thing.id, thing.stamp]));
  }
}

/** Everybody and everything is new for each test, so that none finds what another has left. */
export const test = base.extend<{ evening: Evening }>({
  evening: async ({ browser, baseURL }, use) => {
    const [gm, nora, sam] = await Promise.all([
      Person.signIn(browser, baseURL!, 'GM', 'laptop'),
      Person.signIn(browser, baseURL!, 'Nora', 'phone'),
      Person.signIn(browser, baseURL!, 'Sam', 'phone'),
    ]);
    const { id } = await answerOf(gm.api.post('/api/dh/campaigns', { data: { name: 'The Long Road' } }));
    const evening = new Evening(id, gm, nora, sam);
    for (const player of evening.players) {
      const { token } = await answerOf(gm.api.post(`${evening.api}/invites`));
      await answerOf(player.api.post(`/api/dh/campaigns/join/${token}`));
    }

    await use(evening);

    for (const { page } of evening.everybody) await page.context().close();
    for (const person of evening.everybody) {
      expect.soft(person.unexpectedFaults(), `what went wrong in the browser of ${person.name}`).toEqual([]);
    }
    for (const { name, heard } of evening.players) {
      expect.soft(heard.filter(answer => answer.includes(SECRET)), `what the browser of ${name} should never have got`).toEqual([]);
    }
  },
});
export { expect };
