import { APIRequestContext, Browser, Locator, Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { answerOf } from './answer';

/**
 * The app ignores a tap that comes within 400 ms of another one, or of a change to the button, because nobody
 * means it. Nothing on the screen shows when that time is over, so this is the one fixed wait in these tests.
 */
const LOOKS_FIRST_MS = 450;

/** The app loads its fonts from Google. A test must not depend on that. */
const FONTS = /fonts\.(googleapis|gstatic)\.com/;

const SCREENS = { laptop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };

/** Somebody at the table, with a browser of their own. */
export class Person {
  /** All that the server has told this browser: every answer but pictures, and every message of the live connection. */
  readonly heard: string[] = [];
  /** Only the messages of the live connection. Without it the app asks every ten seconds, so what appears doesn't prove that it works. */
  readonly heardLive: string[] = [];
  /** Errors in the console and refused requests, also those that the page hides. */
  private readonly faults: string[] = [];
  private readonly expectedFaults: RegExp[] = [];

  private constructor(readonly name: string, readonly id: number, readonly page: Page) {}

  /** Someone new, already signed in. */
  static async signIn(browser: Browser, baseURL: string, name: string, screen: keyof typeof SCREENS): Promise<Person> {
    const context = await browser.newContext({ baseURL, viewport: SCREENS[screen] });
    await context.route(FONTS, route => route.fulfill({ contentType: 'text/css', body: '' }));
    const username = `${name}-${randomUUID().slice(0, 8)}`;
    const { id } = await answerOf(context.request.post('/api/auth/dev-login', { data: { email: `${username}@example.test`, username } }));
    const person = new Person(username, id, await context.newPage());
    await person.listen();
    return person;
  }

  /** The server as this person, without the screen. */
  get api(): APIRequestContext {
    return this.page.context().request;
  }

  /**
   * Taps something, or the button with this name, no faster than a person would. Every click in a test goes through here.
   * @param position from its upper left corner, if not in the middle
   */
  async tap(what: string | RegExp | Locator, position?: { x: number; y: number }): Promise<void> {
    const isName = typeof what === 'string' || what instanceof RegExp;
    const target = isName ? this.page.getByRole('button', { name: what, exact: true }) : what;
    await target.waitFor();
    await this.page.waitForTimeout(LOOKS_FIRST_MS);
    await target.click({ position });
  }

  /** A test that makes something go wrong says what the browser will complain about. */
  expectFaults(...faults: RegExp[]): void {
    this.expectedFaults.push(...faults);
  }

  unexpectedFaults(): string[] {
    return this.faults.filter(fault => !this.expectedFaults.some(expected => expected.test(fault)));
  }

  private async listen(): Promise<void> {
    this.page.on('pageerror', error => this.faults.push(String(error)));
    this.page.on('console', message => {
      if (message.type() === 'error') this.faults.push(`${message.text()} ${message.location().url}`);
    });
    this.page.on('response', async response => {
      if (!response.url().includes('/api/')) return;
      if (response.status() >= 400) this.faults.push(`${response.status()} ${response.request().method()} ${response.url()}`);
      if (response.request().resourceType() === 'image') return;
      // The live connection is an answer that never ends. What it says comes one by one, below.
      if (response.url().includes('/api/live')) return;
      this.heard.push(await response.text().catch(() => ''));
    });
    const devTools = await this.page.context().newCDPSession(this.page);
    devTools.on('Network.eventSourceMessageReceived', ({ data }) => {
      this.heard.push(data);
      this.heardLive.push(data);
    });
    await devTools.send('Network.enable');
  }
}
