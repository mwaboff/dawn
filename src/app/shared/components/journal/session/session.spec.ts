import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, delay, firstValueFrom, of, tap } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { GmJournalLine, GmJournalPage, JournalAudience } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { ScreenLayout } from '../../../services/screen-layout.service';
import { FakeJournalLive, fakeJournalLive } from '../../../testing/fake-journal-live';
import { clickAgain, clickNow, clickOnce, clickTime, clickTwice, passTime } from '../../../testing/clicks';
import { FakeJournalServer } from '../../../testing/fake-journal-server';
import { gmJournalPage } from '../../../testing/journal-samples';
import { LAPTOP, PHONE, button, hasButton } from '../../../testing/journal-screen';
import { installResizeObserverStub } from '../../../testing/resize-observer.stub';
import { ANSWER_TIMEOUT_MS } from '../../../utils/save-queue';
import { seenOn } from '../audience/describe-sharing';
import { JournalLive } from '../journal-live.service';
import { JOURNAL_START, JournalWay } from '../journal-place';
import { JournalView } from '../journal-view/journal-view';
import { GameTable } from '../table/game-table.service';
import { LineDrafts } from './line-drafts.service';
import { toDay } from './session-days';

const TODAY = toDay(new Date());

@Component({
  imports: [JournalView],
  template: `<app-journal-view [campaignId]="7" [source]="{ role: 'gm' }" [(way)]="way" />`,
})
class Host {
  readonly way = signal<JournalWay>(JOURNAL_START);
}

describe('A session in the Journal of a GM', () => {
  let live: FakeJournalLive;
  let observers: ReturnType<typeof installResizeObserverStub>;
  let server: FakeJournalServer;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;

  const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
  const field = () => host.querySelector<HTMLTextAreaElement>('app-journal-line-field textarea')!;
  const rows = () => all('app-journal-gm-lines li').map(row => row.querySelector('app-journal-line-text')?.textContent!.trim());
  const says = (text: string) => host.textContent!.includes(text);
  const message = () => host.querySelector('app-journal-sharing-message')!.textContent!;
  const texts = () => server.lines().map(({ text }) => text);
  const audiences = () => server.lines().map(({ audience }) => audience.kind);

  async function settle(ms = 1): Promise<void> {
    passTime(ms);
    await vi.advanceTimersByTimeAsync(ms);
    await fixture.whenStable();
  }

  async function press(text: string, within?: ParentNode): Promise<void> {
    clickOnce(button(text, within));
    await settle();
  }

  async function type(text: string, box = field()): Promise<void> {
    box.focus();
    box.value = text;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }

  /** Before the screen is drawn again. */
  function typeAtOnce(letters: string): void {
    field().value += letters;
    field().dispatchEvent(new Event('input', { bubbles: true }));
  }

  async function key(name: string, init: KeyboardEventInit = {}): Promise<void> {
    pressKey(field(), { key: name, ...init });
    await settle();
  }

  function pressKey(target: Element, init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
    Object.defineProperty(event, 'timeStamp', { value: clickTime() });
    target.dispatchEvent(event);
    return event;
  }

  /** The server says that it is there, and maybe that something has changed. */
  async function hear(change: () => void = () => undefined): Promise<void> {
    change();
    live.hear();
    await settle();
  }

  async function render(width: number, pageId: string | null = 's6'): Promise<void> {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    fixture = TestBed.createComponent(Host);
    if (pageId) fixture.componentInstance.way.set({ at: { kind: 'page', pageId }, trail: [] });
    host = fixture.nativeElement;
    document.body.append(host);
    await settle();
  }

  /** As after a reload of the page. */
  async function comeBack(width = PHONE): Promise<void> {
    fixture.destroy();
    host.remove();
    await render(width);
  }

  function line(id: string, text: string, overrides: Partial<GmJournalLine> = {}): GmJournalLine {
    return { id, text, audience: { kind: 'ALL' }, at: '', step: 0, ...overrides };
  }

  function tonight(lines: GmJournalLine[] = [], date = TODAY): void {
    server.pages.set('s6', gmJournalPage('s6', {
      kind: 'SESSION', title: 'Session 6', session: { number: 6, date, running: true }, audience: { kind: 'ALL' }, parts: [], lines, shown: [],
    }));
  }

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(performance, 'now').mockImplementation(clickTime);
    localStorage.clear();
    live = fakeJournalLive();
    observers = installResizeObserverStub();
    server = new FakeJournalServer();
    server.players = [{ userId: 11, name: 'Ana', characterNames: ['Tam Reed'] }, { userId: 12, name: 'Ben', characterNames: ['Nim Ashe'] }];
    server.pages.set('silas', gmJournalPage('silas', { title: 'Silas' }));
    tonight();
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user: signal({ id: 3 }) } },
        { provide: JournalService, useValue: server },
        GameTable,
        { provide: JournalLive, useValue: live },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    host.remove();
    observers.restore();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('starting one', () => {
    beforeEach(() => server.pages.delete('s6'));

    it('is a button above the list, and leads to its page with the cursor in the field', async () => {
      server.pages.set('s5', gmJournalPage('s5', { kind: 'SESSION', title: 'Session 5', session: { number: 5, running: false } }));
      await render(PHONE, null);
      expect(button('Start session 6').classList).toContain('btn');
      await press('Start session 6');

      expect(server.startSession).toHaveBeenCalledExactlyOnceWith(7, { number: 6, date: TODAY });
      expect(host.querySelector('h1')!.textContent).toBe('Session 6');
      expect(document.activeElement).toBe(field());
    });

    it.each([PHONE, LAPTOP])('stands once in an empty Journal, below the other ways to begin: %i', async width => {
      server.pages.clear();
      await render(width, null);
      const ways = all('.main button, app-journal-list button').map(element => element.textContent!.trim()).filter(Boolean);
      expect(ways.filter(words => words.startsWith('Start session'))).toEqual(['Start session 1']);
      expect(ways.indexOf('Start session 1')).toBeGreaterThan(ways.indexOf('New page'));

      await press('Start session 1');
      expect(document.activeElement).toBe(field());
    });

    it('makes no second one if the answer was lost', async () => {
      await render(PHONE, null);
      server.next.push('lost');
      await press('Start session 1');
      await hear();
      expect(says('Couldn’t start the session.')).toBe(false);
      expect([...server.pages.values()].filter(({ kind }) => kind === 'SESSION')).toHaveLength(1);
      expect(hasButton('Start session')).toBe(false);
    });

    it('says that it failed, and tries again', async () => {
      await render(PHONE, null);
      server.next.push(503);
      await press('Start session 1');
      expect(says('Couldn’t start the session.')).toBe(true);
      await press('Try again to start the session');
      expect(field()).not.toBeNull();
    });
  });

  describe('a line', () => {
    it('is written for the GM, or for everyone with "Undo"', async () => {
      await render(PHONE);
      await type('Nib looks at the red tent.');
      await press('GM only');
      expect(field().value).toBe('');
      expect(message()).toBe('');

      await type('The bridge is gone.');
      await press('Everyone');
      expect(rows()).toEqual(['Nib looks at the red tent.', 'The bridge is gone.']);
      expect(audiences()).toEqual(['GM', 'ALL']);
      expect(message()).toContain('Everyone can see this line now.');

      await press('Undo');
      expect(audiences()).toEqual(['GM', 'GM']);
      expect(message()).toContain('This line is hidden from everyone.');
    });

    it('shows a picture in its size, and a tap opens that and not the line', async () => {
      server.pages.set('s6', gmJournalPage('s6', {
        kind: 'SESSION', title: 'Session 6', session: { number: 6, date: TODAY, running: true }, audience: { kind: 'ALL' }, parts: [], shown: [],
        lines: [line('a', 'Look: ![A door](picture:door)')], pictures: [{ id: 'door', title: '', width: 640, height: 480 }],
      }));
      await render(PHONE);
      const picture = host.querySelector<HTMLElement>('app-journal-gm-lines app-journal-picture')!;
      expect(picture.style.getPropertyValue('--width')).toBe('640px');
      clickOnce(picture.querySelector('img')!);
      await settle();
      expect(document.querySelector('app-journal-picture-viewer')).not.toBeNull();
      expect(host.querySelector('app-journal-line-editor')).toBeNull();
    });

    it.each([[PHONE, ['', 'Nim Ashe', '']], [LAPTOP, ['GM only', 'Nim Ashe', '']]])('has names of players beside it, and "GM only" in words only where there is room: %i', async (width, words) => {
      tonight([line('a', 'Silas lies.', { audience: { kind: 'GM' } }), line('b', 'For one', { audience: { kind: 'SOME', userIds: [12] } }), line('c', 'For all')]);
      await render(width);
      expect(all('app-journal-gm-lines li').map(row => row.querySelector('.who__words')?.textContent!.trim() ?? '')).toEqual(words);
      expect(hasButton('Who sees this line: GM only')).toBe(true);
    });

    it('goes with its page while nobody has that, unless it is for the GM only', async () => {
      tonight([line('a', 'Silas lies.', { audience: { kind: 'GM' } }), line('b', 'For all')]);
      server.pages.set('s6', { ...server.pages.get('s6')!, audience: { kind: 'GM' }, session: { number: 6, running: false } });
      await render(LAPTOP);
      expect(all('app-journal-gm-lines li button[aria-label^="Who sees"]').map(sign => sign.getAttribute('aria-label')))
        .toEqual(['Who sees this line: GM only', 'Who sees this line: Same as the page']);
    });

    it('is in sight once it is written, also if the GM had scrolled up', async () => {
      const style = document.head.appendChild(document.createElement('style'));
      style.textContent = '.main { overflow-y: auto !important; }';
      await render(PHONE);
      const scroller = host.querySelector<HTMLElement>('.main')!;
      vi.spyOn(scroller, 'scrollHeight', 'get').mockReturnValue(900);
      expect(scroller.scrollTop).toBe(0);
      await type('Four notes');
      await press('GM only');
      expect(scroller.scrollTop).toBe(900);
      style.remove();
    });

    it('says that the page is open now as well, with the first one for everyone', async () => {
      server.pages.set('s6', { ...server.pages.get('s6')!, audience: { kind: 'GM' } });
      await render(PHONE);
      await type('Bells');
      await press('Everyone');
      expect(message()).toContain('Everyone can see this line now, and the name of its page.');
      await press('Undo');
      expect(server.pages.get('s6')!.audience.kind).toBe('GM');
    });

    it('is sent with Enter on a laptop, but not from a phone or while a word is composed', async () => {
      await render(LAPTOP);
      await type('One');
      await key('Enter', { isComposing: true });
      await key('Enter', { shiftKey: true });
      expect(server.addLine).not.toHaveBeenCalled();
      await key('Enter');
      await type('Two');
      await key('Enter', { ctrlKey: true });
      expect(server.lines().map(({ text, audience }) => [text, audience.kind])).toEqual([['One', 'GM'], ['Two', 'ALL']]);

      await comeBack(PHONE);
      await type('Three');
      await key('Enter');
      expect(server.lines()).toHaveLength(2);
    });

    it('leaves an empty box for the very next key, after Enter and after a tap', async () => {
      await render(LAPTOP);
      await type('Four notes');
      pressKey(field(), {});
      typeAtOnce('Rain');
      await settle();
      clickOnce(button('GM only'));
      typeAtOnce('The bell rang');
      pressKey(field(), { ctrlKey: true });
      typeAtOnce('T');
      await settle();
      expect(texts()).toEqual(['Four notes', 'Rain', 'The bell rang']);
      expect(audiences()).toEqual(['GM', 'GM', 'ALL']);
      expect(field().value).toBe('T');
    });

    it.each([['historyRedo', true], ['historyUndo', false], ['insertText', false]])('has a box that refuses only "Redo": %s', async (inputType, isRefused) => {
      await render(LAPTOP);
      const event = new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true });
      field().dispatchEvent(event);
      expect(event.defaultPrevented).toBe(isRefused);
    });

    it('does not go to everyone with a tap that was meant for something else', async () => {
      await render(PHONE);
      const everyoneAt = async (timeStamp: number) => {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'timeStamp', { value: timeStamp });
        button('Everyone').dispatchEvent(event);
        await settle();
      };
      await type('S');
      // The button has come under the finger just now.
      await everyoneAt(clickTime() + 100);
      expect(texts()).toEqual([]);
      await type('Silas');
      clickOnce(host.querySelector('h1')!);
      clickAgain(button('Everyone'), 'finger');
      await settle();
      expect(texts()).toEqual([]);

      await press('Everyone');
      expect(texts()).toEqual(['Silas']);
    });

    it('is written once if only the answer was lost', async () => {
      await render(PHONE);
      server.next.push('lost');
      await type('The bridge is gone.');
      await press('Everyone');
      expect(says('One line may not have arrived. It is safe on this device.')).toBe(true);

      await hear();
      expect(texts()).toEqual(['The bridge is gone.']);
      expect(rows()).toEqual(['The bridge is gone.']);
      expect(says('may not have arrived')).toBe(false);
    });

    describe('that had no answer, and was corrected on another device,', () => {
      async function writeAndCorrect(): Promise<void> {
        await render(PHONE);
        server.next.push('lost');
        await type('Rain');
        await press('Everyone');
        server.setLine(server.lines()[0].id, { text: 'Rain and thunder', step: 1 });
      }

      it('stays as it is there, and what was written here is not saved', async () => {
        await writeAndCorrect();
        await hear();
        expect(server.lines()).toMatchObject([{ text: 'Rain and thunder', audience: { kind: 'ALL' } }]);
        expect(rows()).toEqual(['Rain and thunder', 'Rain']);
        expect(says('Couldn’t save a line: it was changed on another device. It is kept on this device.')).toBe(true);
      });

      it('is hidden if the GM says so here', async () => {
        await writeAndCorrect();
        await press('Not sure it arrived');
        await press('GM only', all('app-journal-line-editor')[0]);
        expect(server.lines()).toMatchObject([{ text: 'Rain and thunder', audience: { kind: 'GM' } }]);
      });
    });

    it('stands there once, and says who it is for, while it is not known whether it arrived', async () => {
      await render(PHONE);
      server.next.push('lost');
      await type('Four notes');
      await press('Everyone');
      server.getGmPage.mockClear();
      server.next.push('lost');
      await hear();
      expect(texts()).toEqual(['Four notes']);
      expect(rows()).toEqual(['Four notes']);
      server.next.push(0);
      await type('Five notes');
      await press('GM only');
      expect(all('app-journal-gm-lines li').at(-1)!.textContent).toMatch(/Not saved\s*GM only/);
    });

    it('is still there after the server was away and the app was closed, in its order', async () => {
      await render(PHONE);
      server.next.push(0, 0);
      await type('One');
      await press('GM only');
      await type('Two');
      await press('GM only');
      await type('Thr');
      expect(rows()).toEqual(['One', 'Two']);
      expect(says('Couldn’t save 2 lines. They are kept on this device.')).toBe(true);

      server.next.length = 0;

      await comeBack();
      expect(field().value).toBe('Thr');
      await hear();
      expect(texts()).toEqual(['One', 'Two']);
      expect(rows()).toEqual(['One', 'Two']);
    });

    it('says of several that they may not have arrived if that is so for one of them', async () => {
      await render(PHONE);
      server.next.push(0, 0, 0);
      await type('One');
      await press('Everyone');
      await type('Two');
      await press('GM only');
      expect(says('2 lines may not have arrived. They are safe on this device.')).toBe(true);
    });

    describe('and the button above its field', () => {
      const live = 'Write live for everyone';
      const pointer = (type: string) => document.body.dispatchEvent(new Event(type, { bubbles: true }));
      beforeEach(async () => {
        await render(PHONE);
        field().focus();
        await settle();
      });

      it.each(['pointerup', 'pointercancel'])('moves the lines only after the click that takes the cursor away: %s', async release => {
        pointer('pointerdown');
        field().blur();
        await settle(500);
        expect(hasButton(live)).toBe(true);
        pointer(release);
        expect(hasButton(live)).toBe(true);
        await settle();
        expect(hasButton(live)).toBe(false);
      });

      it('goes at once with a key, and stays with a press in the field', async () => {
        pointer('pointerdown');
        pointer('pointerup');
        await settle();
        expect(hasButton(live)).toBe(true);
        field().blur();
        await settle();
        expect(hasButton(live)).toBe(false);
      });

      it('leaves nothing behind when the page is left right then', async () => {
        pointer('pointerdown');
        pointer('pointerup');
        fixture.destroy();
        const focus = vi.spyOn(Document.prototype, 'activeElement', 'get');
        await vi.advanceTimersByTimeAsync(1000);
        pointer('pointerup');
        await vi.advanceTimersByTimeAsync(1000);
        expect(focus).not.toHaveBeenCalled();
      });
    });

    it('does not go to everyone by itself after more than a minute', async () => {
      await render(PHONE);
      server.next.push(0);
      await type('The bridge is gone.');
      await press('Everyone');
      await settle(61_000);
      await hear();
      expect(server.lines()).toHaveLength(0);

      await press('Try again to save what you wrote');
      expect(audiences()).toEqual(['ALL']);
    });

    it('keeps what stands in the field in all tabs', async () => {
      await render(PHONE);
      await type('Half a sen');
      const [[name, text]] = Object.entries(localStorage).filter(([key]) => key.endsWith('field'));
      expect(JSON.parse(text)).toBe('Half a sen');

      localStorage.removeItem(name);
      window.dispatchEvent(new StorageEvent('storage'));
      await settle();
      expect(field().value).toBe('');
    });
  });

  describe('changing a line', () => {
    beforeEach(() => tonight([line('a', 'Four notes'), line('b', 'Silas lies.', { audience: { kind: 'GM' } })]));
    const editor = () => host.querySelector<HTMLTextAreaElement>('app-journal-line-editor textarea')!;
    const tap = async (text: string) => {
      clickOnce(all('app-journal-gm-lines app-journal-line-text').find(element => element.textContent!.includes(text))!);
      await settle();
    };

    it('happens in its place, with the field for a new one gone meanwhile', async () => {
      await render(PHONE);
      await tap('Four notes');
      expect(document.activeElement).toBe(editor());
      expect(field()).toBeNull();

      await type('Four notes, very low', editor());
      await press('Save');
      expect(texts()).toEqual(['Four notes, very low', 'Silas lies.']);
      expect(field()).not.toBeNull();
      expect(server.setAudience).not.toHaveBeenCalled();
    });

    describe('that others can see by now', () => {
      const secret = 'Silas is the traitor';
      const shareElsewhere = () => server.setLine('b', { audience: { kind: 'ALL' } });

      it('saves nothing, says why with the true sign, and saves only when the GM says so again', async () => {
        await render(PHONE);
        await tap('Silas lies.');
        shareElsewhere();
        await type(secret, editor());
        await press('Save');
        await hear();
        await hear();
        expect(texts()).toEqual(['Four notes', 'Silas lies.']);
        expect(says('Not saved: this line has other readers now.')).toBe(true);
        expect(rows()[1]).toBe(secret);
        expect(all('app-journal-gm-lines li')[1].textContent).toMatch(/Not saved\s*Everyone/);

        // The focus alone, as when a finger goes down on it, brings nothing that would push it away.
        button('Look at it').focus();
        await settle();
        expect(hasButton('Write live for everyone')).toBe(false);
        await press('Look at it');
        expect(editor().value).toBe(secret);
        expect(says('Not saved: this line has other readers now.')).toBe(true);
        expect(host.querySelector('app-journal-line-editor app-journal-audience-label')!.textContent).toContain('Everyone');
        await settle(1000);
        await press('Save');
        expect(server.lines()[1]).toMatchObject({ text: secret, audience: { kind: 'ALL' } });
      });

      it('leads there also where the session stands beside the list by itself', async () => {
        await render(LAPTOP, null);
        await tap('Silas lies.');
        shareElsewhere();
        await type(secret, editor());
        await press('Save');
        await hear();
        await press('Look at it');
        expect(editor().value).toBe(secret);
      });

      it('takes no tap for an answer that comes before the GM can have read why', async () => {
        await render(PHONE);
        await tap('Silas lies.');
        shareElsewhere();
        await type(secret, editor());
        clickTwice(button('Save'), 'finger');
        await settle();
        await hear();
        await press('Look at it');
        expect(says('Not saved: this line has other readers now.')).toBe(true);
        await settle(800);
        clickNow(button('Save'));
        await settle();
        expect(texts()).toEqual(['Four notes', 'Silas lies.']);

        await settle(300);
        clickNow(button('Save'));
        await settle();
        expect(texts()).toEqual(['Four notes', secret]);
      });

      it('sends only the others with "Try again", and says why for more than one as well', async () => {
        tonight([line('a', 'Four notes', { audience: { kind: 'GM' } }), line('b', 'Silas lies.', { audience: { kind: 'GM' } }), line('c', 'The end', { audience: { kind: 'GM' } })]);
        await render(PHONE);
        for (const [before, after] of [['Four notes', 'Four secret notes'], ['Silas lies.', secret], ['The end', 'The bitter end']]) {
          await tap(before);
          await type(after, editor());
          server.next.push(0, 0);
          await press('Save');
          server.next.splice(0);
        }
        expect(says('Couldn’t save 3 lines. They are kept on this device.')).toBe(true);
        expect(hasButton('Look at')).toBe(false);
        server.setLine('a', { audience: { kind: 'ALL' } });
        shareElsewhere();
        await hear();
        await hear();
        expect(texts()).toEqual(['Four notes', 'Silas lies.', 'The bitter end']);
        expect(says('Not saved: these 2 lines have other readers now.')).toBe(true);
        expect(hasButton('Try again to save what you wrote')).toBe(false);

        server.next.push(0);
        await type('Rain');
        await press('GM only');
        expect(says('Couldn’t save 3 lines. 2 of them have other readers now. They are kept on this device.')).toBe(true);
        await press('Try again to save what you wrote');
        expect(texts()).toEqual(['Four notes', 'Silas lies.', 'The bitter end', 'Rain']);

        await press('Look at them');
        expect(editor().value).toBe('Four secret notes');
        await press('Save');
        await press('Look at it');
        expect(editor().value).toBe(secret);
        await press('Save');
        expect(texts()).toEqual(['Four secret notes', secret, 'The bitter end', 'Rain']);
        expect(host.querySelector('app-save-problem')).toBeNull();
      });

      it('leads to a line of an earlier session, opens the lines that are folded there, and saves it at once', async () => {
        server.pages.set('s5', gmJournalPage('s5', {
          kind: 'SESSION', title: 'Session 5', session: { number: 5, date: '2026-12-01', running: false }, audience: { kind: 'ALL' },
          parts: [{ id: 'recap', text: 'It rained.', audience: { kind: 'ALL' } }], lines: [line('old', 'An old line', { audience: { kind: 'GM' } })],
        }));
        await render(PHONE, 's5');
        await tap('An old line');
        server.setLine('old', { audience: { kind: 'ALL' } });
        await type('An old secret', editor());
        await press('Save');
        fixture.componentInstance.way.set({ at: { kind: 'page', pageId: 's6' }, trail: [] });
        await settle();
        await press('Look at it');
        await settle();
        expect(host.querySelector('h1')!.textContent).toContain('Session 5');
        expect(editor().value).toBe('An old secret');
        expect(host.querySelector<HTMLDetailsElement>('app-journal-gm-lines details')!.open).toBe(true);
        expect(host.querySelector('app-journal-line-editor app-journal-audience-label')!.textContent).toContain('Everyone');

        await settle(1000);
        await press('Save');
        expect(server.pages.get('s5')!.lines[0]).toMatchObject({ text: 'An old secret', audience: { kind: 'ALL' } });
        expect(says('Not saved')).toBe(false);
      });

      it('saves nothing either if the sign has changed while the GM was typing', async () => {
        await render(PHONE);
        await tap('Silas lies.');
        await type(secret, editor());
        await hear(shareElsewhere);
        await press('Save');
        expect(texts()).toEqual(['Four notes', 'Silas lies.']);
        expect(says('Not saved: this line has other readers now.')).toBe(true);
      });

      it('keeps what was meant for one player from the others', async () => {
        server.setLine('b', { audience: { kind: 'SOME', userIds: [11] } });
        await render(PHONE);
        await tap('Silas lies.');
        await type(secret, editor());
        await hear(shareElsewhere);
        await press('Save');
        expect(texts()).toEqual(['Four notes', 'Silas lies.']);
        expect(says('this line has other readers now')).toBe(true);
      });

      it('keeps it from them also when the server was away meanwhile', async () => {
        server.setLine('b', { audience: { kind: 'SOME', userIds: [11] } });
        await render(PHONE);
        await tap('Silas lies.');
        await type(secret, editor());
        server.next.push(0);
        await press('Save');
        expect(says('Couldn’t save a line. It is kept on this device.')).toBe(true);
        shareElsewhere();
        server.next.push(0);
        await hear();
        await press('Try again to save what you wrote');
        expect(texts()).toEqual(['Four notes', 'Silas lies.']);
        expect(says('this line has other readers now')).toBe(true);
      });

      it('knows a line for the GM only by its key, and does not write into it once everyone has it', async () => {
        await render(PHONE);
        server.next.push('lost');
        await type('Nim is here');
        await press('GM only');
        server.setLine(server.lines().at(-1)!.id, { audience: { kind: 'ALL' } });
        await press('Not saved');
        await type('Nim is the traitor', editor());
        await press('GM only');
        await hear();
        expect(texts()).toEqual(['Four notes', 'Silas lies.', 'Nim is here']);
        expect(says('this line has other readers now')).toBe(true);
      });

      it('sends nothing for an Enter that is held down', async () => {
        await render(LAPTOP);
        await tap('Silas lies.');
        shareElsewhere();
        await type(secret, editor());
        const hold = async (repeat: boolean) => {
          pressKey(document.activeElement!, { repeat });
          await settle(30);
        };
        await hold(false);
        for (let i = 0; i < 20; i++) await hold(true);
        expect(texts()).toEqual(['Four notes', 'Silas lies.']);
        expect(server.editLine).toHaveBeenCalledTimes(1);
      });

      it('sends nothing for an Enter that is held down on a button, however long', async () => {
        await render(LAPTOP);
        await tap('Silas lies.');
        shareElsewhere();
        await type(secret, editor());
        await press('Save');
        await settle(2000);
        // The browser clicks a button only if nobody prevents that.
        expect(pressKey(button('Look at it'), { repeat: true }).defaultPrevented).toBe(true);
        await tap(secret);
        expect(pressKey(button('Save'), { repeat: true }).defaultPrevented).toBe(true);
      });

      it('does not count that a line which had not been answered was only then given to everyone', async () => {
        await render(PHONE);
        server.next.push('lost');
        await type('Nim is here');
        await press('GM only');
        await press('Not saved');
        const load = server.getGmPage.getMockImplementation()!;
        server.getGmPage.mockImplementation(() => NEVER);
        clickOnce(button('Everyone', all('app-journal-line-editor')[0]));
        await settle();
        expect(server.lines().at(-1)).toMatchObject({ text: 'Nim is here', audience: { kind: 'ALL' } });
        await tap('Nim is here');
        server.getGmPage.mockImplementation(load);
        await type('Nim was here', editor());
        await press('Save');
        expect(server.lines().at(-1)!.text).toBe('Nim was here');
        expect(says('this line has other readers now')).toBe(false);
      });

      it('is not given to everyone with a text from another device', async () => {
        await render(PHONE);
        server.next.push('lost');
        await type('Nim is here');
        await press('GM only');
        await press('Not saved');
        server.setAudience.mockImplementationOnce((campaignId, request) => {
          server.setLine(request.id, { text: 'Nim is the spy' });
          return server.setAudience(campaignId, request);
        });
        clickOnce(button('Everyone', all('app-journal-line-editor')[0]));
        await settle();
        expect(server.lines().at(-1)).toMatchObject({ text: 'Nim is the spy', audience: { kind: 'GM' } });
        expect(says('Couldn’t save a line: this line has changed in the meantime. It is kept on this device.')).toBe(true);
      });

      it('does not count that the GM has just given the line to everyone', async () => {
        await render(PHONE);
        await press('Who sees this line: GM only');
        await press('Also players who join later');
        server.getGmPage.mockImplementationOnce(() => NEVER);
        await tap('Silas lies.');
        await type('Silas lied.', editor());
        await press('Save');
        expect(server.lines()[1]).toMatchObject({ text: 'Silas lied.', audience: { kind: 'ALL' } });
        expect(says('this line has other readers now')).toBe(false);
      });

      it('does not count the change that the GM has just made here', async () => {
        await render(PHONE);
        await press('Who sees this line: Everyone');
        await press('GM only');
        // The page isn't loaded again yet.
        server.getGmPage.mockImplementationOnce(() => NEVER);
        await tap('Four notes');
        await type('Five notes', editor());
        await press('Save');
        expect(server.lines()[0]).toMatchObject({ text: 'Five notes', audience: { kind: 'GM' } });
        expect(says('this line has other readers now')).toBe(false);
      });
    });

    it('is kept over a reload, and dropped with "Cancel"', async () => {
      await render(PHONE);
      await tap('Four notes');
      await type('Five notes', editor());
      await comeBack();
      expect(editor().value).toBe('Five notes');
      await press('Cancel');
      expect(rows()[0]).toBe('Four notes');
      expect(server.editLine).not.toHaveBeenCalled();
    });

    it('says in words that it is not known who sees it, also on a phone', async () => {
      await render(PHONE);
      server.next.push(0);
      server.getGmPage.mockReturnValue(NEVER);
      await press('Who sees this line: Everyone');
      await press('GM only', document.querySelector('.popover')!);
      expect(all('app-journal-gm-lines .who__words').map(words => words.textContent!.trim())).toEqual(['Not known', 'Not known']);
    });

    it('asks before it deletes one', async () => {
      await render(PHONE);
      await tap('Four notes');
      await press('Delete');
      expect(server.deleteLine).not.toHaveBeenCalled();
      await press('Delete');
      expect(texts()).toEqual(['Silas lies.']);
      expect(rows()).toEqual(['Silas lies.']);
    });

    it('keeps the text if the line was deleted somewhere else', async () => {
      await render(PHONE);
      await tap('Four notes');
      await type('Five notes', editor());
      await hear(() => server.setLine('a', null));
      expect(rows()).toEqual(['Silas lies.', 'Five notes']);
      expect(says('it was deleted on another device')).toBe(true);

      await press('Look at it');
      await press('GM only');
      expect(server.lines()[1]).toMatchObject({ text: 'Five notes', audience: { kind: 'GM' } });
    });

    it('never shares a line that may not have arrived when it is deleted or hidden', async () => {
      await render(PHONE);
      server.next.push(0);
      await type('The traitor is Silas');
      await press('Everyone');
      await press('Not sure it arrived');
      expect(says('Everyone may have this line already.')).toBe(true);
      await press('Delete');
      await press('Delete');
      expect(server.addLine.mock.calls.slice(1).map(([, { audience }]) => audience.kind)).not.toContain('ALL');
      expect(texts()).toEqual(['Four notes', 'Silas lies.']);

      server.next.push('lost');
      server.next.push('lost');
      await type('Nim is his sister');
      await press('Everyone');
      expect(says('One line may not have arrived.')).toBe(true);
      await press('Not sure it arrived');
      await press('GM only');
      await hear();
      expect(server.lines().at(-1)).toMatchObject({ text: 'Nim is his sister', audience: { kind: 'GM' } });
      expect(server.lines()).toHaveLength(3);
    });

    it('does not give a line that is not saved to everyone with a hasty tap', async () => {
      await render(PHONE);
      server.next.push(0);
      await type('The traitor is Silas');
      await press('GM only');
      clickOnce(button('Not saved'));
      await settle();
      const everyone = button('Everyone', all('app-journal-line-editor')[0]);
      clickAgain(everyone, 'finger');
      await settle();
      expect(editor()).not.toBeNull();
      expect(texts()).not.toContain('The traitor is Silas');
    });

    it('gives a line to one player, with only the choices that a line has', async () => {
      await render(PHONE);
      await press('Who sees this line: GM only');
      expect(all('app-journal-audience-window button').map(element => element.textContent!.trim().replace(/\s+/g, ' ')).join('|')).not.toContain('Same as the page');
      const player = all('app-journal-audience-window [role=checkbox], app-journal-audience-window input[type=checkbox], app-journal-audience-window button')
        .find(element => (element.closest('label') ?? element).textContent!.includes('Tam Reed'))!;
      clickOnce(player);
      await settle();
      expect(server.lines()[1].audience).toEqual({ kind: 'SOME', userIds: [11] });
    });
  });

  describe('writing live', () => {
    it('is offered only while the field is empty', async () => {
      await render(PHONE);
      field().focus();
      await settle();
      expect(hasButton('Write live for everyone')).toBe(true);
      await type('The traitor');
      expect(hasButton('Write live for everyone')).toBe(false);
    });

    it.each(['finger', 'mouse'] as const)('does not begin with the second tap on "Everyone" by a %s', async by => {
      await render(PHONE);
      await type('One');
      clickOnce(button('Everyone'));
      await settle(500);
      clickAgain(button('Write live for everyone'), by);
      await settle();
      await type('Two');
      expect(host.querySelector('app-journal-line-field')!.classList).not.toContain('is-live');
      expect(texts()).toEqual(['One']);
    });

    it('does not begin with a tap that was meant for something else', async () => {
      await render(PHONE);
      field().focus();
      await settle(1000);
      clickOnce(button('End session').parentElement!);
      clickAgain(button('Write live for everyone'), 'finger');
      await settle();
      expect(host.querySelector('app-journal-line-field')!.classList).not.toContain('is-live');
    });

    it('sends what is typed, says so all the time, and ends with "Done"', async () => {
      await render(PHONE);
      field().focus();
      await settle();
      await press('Write live for everyone');
      expect(says('Live: everyone sees what you type')).toBe(true);
      expect(field().placeholder).toBe('');
      expect(server.addLine).not.toHaveBeenCalled();

      await type('Something');
      await type('Something climbs the pier');
      await settle(400);
      expect(server.lines()[0]).toMatchObject({ text: 'Something climbs the pier', live: true, audience: { kind: 'ALL' } });
      expect(rows()).toEqual([]);

      await press('Done');
      expect(server.lines()[0].live).toBe(false);
      expect(rows()).toEqual(['Something climbs the pier']);
      expect(message()).toContain('Everyone can see this line now.');
      await press('Undo');
      expect(audiences()).toEqual(['GM']);
    });

    async function goLive(text: string): Promise<void> {
      field().focus();
      await settle();
      await press('Write live for everyone');
      await type(text);
    }

    it('leaves an empty box for the very next key after "Done"', async () => {
      await render(LAPTOP);
      await goLive('Something climbs');
      clickOnce(button('Done'));
      typeAtOnce('Silas');
      await key('Enter');
      expect(texts()).toEqual(['Something climbs', 'Silas']);
      expect(audiences()).toEqual(['ALL', 'GM']);
    });

    it('leaves no line behind without a text', async () => {
      await render(PHONE);
      await goLive('S');
      await type('');
      await press('Done');
      expect(server.lines()).toEqual([]);
      expect(rows()).toEqual([]);
    });

    it('ends when the GM goes elsewhere, and the line stays with all of its text', async () => {
      await render(PHONE);
      await goLive('S');
      await type('Something climbs');
      await press('Journal');
      expect(server.lines()[0]).toMatchObject({ text: 'Something climbs', live: false });
    });

    it('sends nothing more after the line was hidden somewhere else', async () => {
      await render(PHONE);
      await goLive('S');
      server.setLine(server.lines()[0].id, { audience: { kind: 'GM' }, live: false });
      await type('Silas');
      await settle(400);
      expect(says('Players no longer see you type, and this line is hidden. Your text is still here.')).toBe(true);
      clickNow(button('Done'));
      await settle();
      expect(texts()).toEqual(['S']);
      await press('Done');
      expect(server.lines()[0]).toMatchObject({ text: 'Silas', audience: { kind: 'GM' }, live: false });
      expect(message()).toBe('');
    });

    it('keeps for the GM what was typed into a hidden line, if they leave without "Done"', async () => {
      await render(PHONE);
      await goLive('S');
      server.setLine(server.lines()[0].id, { audience: { kind: 'GM' }, live: false });
      await type('Silas');
      await settle(400);
      await press('Journal');
      await hear();
      expect(texts()).toEqual(['S']);

      await press('Tonight');
      expect(rows()).toEqual(['Silas']);
      expect(says('this line has other readers now')).toBe(true);
    });

    it('says that one player has the line now, before that player gets the rest', async () => {
      await render(PHONE);
      await goLive('The duke');
      server.setLine(server.lines()[0].id, { audience: { kind: 'SOME', userIds: [12] }, live: false });
      await type('The duke did it');
      await settle(400);
      expect(says('Players no longer see you type. “Done” sends the rest to Nim Ashe only.')).toBe(true);
      expect(texts()).toEqual(['The duke']);
      await press('Done');
      expect(server.lines()[0]).toMatchObject({ text: 'The duke did it', audience: { kind: 'SOME', userIds: [12] } });
    });

    it('says so too if the page of the session is not for everyone any more', async () => {
      await render(PHONE);
      await goLive('The duke');
      server.changeElsewhere('s6', { audience: { kind: 'SOME', userIds: [11] } });
      await type('The duke did it');
      await settle(400);
      expect(says('“Done” sends the rest to Tam Reed only.')).toBe(true);
    });

    it('is red only while something is not sent', async () => {
      const isRed = () => host.querySelector('app-journal-line-field .state')!.classList.contains('is-trouble');
      await render(PHONE);
      await goLive('S');
      expect(isRed()).toBe(false);
      server.next.push(0);
      await type('Silas');
      await settle(400);
      expect(isRed()).toBe(true);

      await settle(20_000);
      expect(isRed()).toBe(false);
      server.setLine(server.lines()[0].id, { live: false });
      await type('Silas lies');
      await settle(400);
      expect(says('Players no longer see you type.')).toBe(true);
      expect(isRed()).toBe(false);
    });

    it('does not bring the rest to anybody while it is not known who that is', async () => {
      await render(PHONE);
      await goLive('The duke');
      server.setLine(server.lines()[0].id, { audience: { kind: 'SOME', userIds: [12] }, live: false });
      server.getGmPage.mockImplementationOnce(() => NEVER);
      await type('The duke did it');
      await settle(400);
      expect(host.querySelector('app-journal-line-field .state')!.textContent).toBe('Players no longer see you type.');
      await press('Done');
      expect(texts()).toEqual(['The duke']);
      expect(says('Not saved: this line has other readers now.')).toBe(true);
    });

    const leavePage = (type: 'pagehide' | 'pageshow') => window.dispatchEvent(new Event(type));

    it('never sends what waits for "Done" because the page was closed', async () => {
      await render(PHONE);
      await goLive('The abbot');
      server.setLine(server.lines()[0].id, { live: false });
      await type('The abbot is');
      await settle(400);
      expect(says('Players no longer see you type. “Done” sends them the rest.')).toBe(true);
      await type('The abbot is the murderer');
      leavePage('pagehide');
      await comeBack();
      await hear();
      await hear();
      expect(texts()).toEqual(['The abbot is']);
      expect(rows()).toEqual(['The abbot is the murderer']);
      expect(says('Couldn’t save a line: its end wasn’t sent.')).toBe(true);
    });

    it('sends with "Try again" what had no answer, and leaves what is no longer live to the GM', async () => {
      await render(PHONE);
      await goLive('The abbot');
      server.setLine(server.lines().at(-1)!.id, { live: false });
      await type('The abbot is');
      await settle(400);
      await type('The abbot is the murderer');
      leavePage('pagehide');
      await comeBack();
      await hear();
      server.next.push(0);
      await type('Rain');
      await press('Everyone');
      await press('Try again to save what you wrote');
      await hear();

      expect(texts()).toEqual(['The abbot is', 'Rain']);
      expect(rows()).toContain('The abbot is the murderer');
      expect(says('Couldn’t save a line: its end wasn’t sent.')).toBe(true);
    });

    it('goes on when the browser brings the page back as it was', async () => {
      await render(PHONE);
      await goLive('S');
      await type('Some');
      leavePage('pagehide');
      leavePage('pageshow');
      await hear();
      await settle(400);
      expect(server.lines()[0]).toMatchObject({ text: 'Some', live: true });
      expect(says('Live: everyone sees what you type')).toBe(true);
    });

    it('sends the last words at once when the page goes out of sight', async () => {
      await render(PHONE);
      await goLive('S');
      await type('Something climbs');
      expect(texts()).toEqual(['S']);
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
      await settle();
      expect(texts()).toEqual(['Something climbs']);
    });

    it('still says "Live" while another line is being changed', async () => {
      tonight([line('a', 'Four notes')]);
      await render(PHONE);
      await goLive('Something');
      await hear();
      clickOnce(all('app-journal-gm-lines app-journal-line-text')[0]);
      await settle();
      expect(field()).toBeNull();
      expect(rows().at(-1)).toBe('LiveSomething');
      // It has its own field, once that is back.
      clickOnce(all('app-journal-gm-lines app-journal-line-text').at(-1)!);
      await settle();
      expect(host.querySelector<HTMLTextAreaElement>('app-journal-line-editor textarea')!.value).toBe('Four notes');
      await press('Cancel');
      expect(field().value).toBe('Something');
      expect(rows()).toEqual(['Four notes']);
    });

    it('gives the text back if the line was deleted somewhere else', async () => {
      await render(PHONE);
      await goLive('S');
      server.setLine(server.lines()[0].id, null);
      await type('Silas');
      await settle(400);
      expect(says('Players no longer see you type, and this line was deleted.')).toBe(true);
      expect(field().value).toBe('Silas');
      expect(server.lines()).toEqual([]);
    });

    describe('that another device has finished', () => {
      const CHANGED = 'Players no longer see you type, and this line was changed on another device. Your text is still here.';
      /** As a correction does it there: with the next number, and not live any more. */
      const finishElsewhere = (text: string) => {
        const { id, step } = server.lines()[0];
        server.setLine(id, { text, step: step + 1, live: false });
      };

      it('leaves the line as it is there, and keeps what differs as a text that is not sent', async () => {
        await render(PHONE);
        await goLive('She falls asleep');
        await hear(() => finishElsewhere('She falls asleep and wakes'));
        expect(says(CHANGED)).toBe(true);
        expect(says('Live: everyone sees what you type')).toBe(false);
        expect(rows()).toEqual(['She falls asleep and wakes']);
        expect(field().value).toBe('She falls asleep');

        await settle(20_000);
        expect(texts()).toEqual(['She falls asleep and wakes']);
        await press('GM only');
        expect(texts()).toEqual(['She falls asleep and wakes', 'She falls asleep']);
        expect(audiences()).toEqual(['ALL', 'GM']);
        expect(says(CHANGED)).toBe(false);
      });

      it('leaves an empty field if nothing differs', async () => {
        await render(PHONE);
        await goLive('She falls asleep');
        await type('She falls asleep and wakes');
        await hear(() => finishElsewhere('She falls asleep and wakes'));
        expect(field().value).toBe('');
        expect(host.querySelector('app-journal-line-field .state')).toBeNull();
        expect(rows()).toEqual(['She falls asleep and wakes']);
        await settle(20_000);
        expect(server.lines()[0].step).toBe(1);
      });

      it('leaves it too if the GM types on before that is heard', async () => {
        await render(PHONE);
        await goLive('She falls asleep');
        finishElsewhere('She falls asleep and wakes');
        await type('She falls asleep and snores');
        await settle(400);
        expect(says(CHANGED)).toBe(true);
        expect(field().value).toBe('She falls asleep and snores');
        expect(texts()).toEqual(['She falls asleep and wakes']);
        expect(rows()).toEqual(['She falls asleep and wakes']);
      });

      it('leaves it too after many tries without an answer', async () => {
        await render(PHONE);
        await goLive('She falls asleep');
        server.next.push(0, 0, 0, 0);
        await type('She falls asleep and snores');
        await settle(7000);
        expect(says('Not sent.')).toBe(true);
        finishElsewhere('She falls asleep and wakes');
        await settle(4000);
        expect(says(CHANGED)).toBe(true);
        expect(texts()).toEqual(['She falls asleep and wakes']);
      });

      it('leaves it too if "Done" comes before that is heard, and says why the text is not saved', async () => {
        await render(PHONE);
        await goLive('She falls asleep');
        finishElsewhere('She falls asleep and wakes');
        await press('Done');
        expect(texts()).toEqual(['She falls asleep and wakes']);
        expect(says('Couldn’t save a line: it was changed on another device. It is kept on this device.')).toBe(true);
        await hear();
        expect(rows()).toEqual(['She falls asleep and wakes', 'She falls asleep']);

        await press('Look at it');
        await press('GM only', host.querySelector('app-journal-line-editor')!);
        expect(texts()).toEqual(['She falls asleep and wakes', 'She falls asleep']);
        expect(audiences()).toEqual(['ALL', 'GM']);
      });

      it('leaves it too if the GM saves only later what was left of it here', async () => {
        await render(PHONE);
        await goLive('She falls asleep');
        server.setLine(server.lines()[0].id, { live: false });
        await type('She falls asleep and');
        await settle(400);
        await type('She falls asleep and snores');
        leavePage('pagehide');
        finishElsewhere('She falls asleep and wakes');
        await comeBack();
        await press('Look at it');
        await press('Save');
        expect(texts()).toEqual(['She falls asleep and wakes']);
        expect(says('Couldn’t save a line: it was changed on another device.')).toBe(true);
      });

      it.each(['hides', 'deletes'] as const)('%s it if the GM says so here, also if it is not known whether it arrived', async how => {
        await render(PHONE);
        server.next.push('lost', 0);
        await goLive('She falls asleep');
        await press('Done');
        finishElsewhere('She falls asleep and wakes');
        await press('Not sure it arrived');
        const editor = all('app-journal-line-editor')[0];
        if (how === 'hides') {
          await press('GM only', editor);
          expect(server.lines()).toMatchObject([{ text: 'She falls asleep and wakes', audience: { kind: 'GM' } }]);
          expect(rows()).toContain('She falls asleep');
        } else {
          await press('Delete', editor);
          await press('Delete', editor);
          expect(server.lines()).toEqual([]);
          expect(rows()).toEqual([]);
        }
      });

      it('says who sees the line if it was hidden there, before anything more is typed', async () => {
        await render(PHONE);
        await goLive('The duke');
        server.next.push(0);
        await type('The duke did it');
        await settle(400);
        await hear(() => server.setLine(server.lines()[0].id, { audience: { kind: 'GM' }, live: false }));
        expect(says('Players no longer see you type, and this line is hidden. Your text is still here.')).toBe(true);
        await settle(20_000);
        expect(texts()).toEqual(['The duke']);
        await press('Done');
        expect(server.lines()[0]).toMatchObject({ text: 'The duke did it', audience: { kind: 'GM' } });
      });

      it('gives the text back as soon as the page does not have the line any more', async () => {
        await render(PHONE);
        await goLive('The duke');
        await hear(() => server.setLine(server.lines()[0].id, null));
        expect(says('Players no longer see you type, and this line was deleted. Your text is still here.')).toBe(true);
        expect(says('Live: everyone sees what you type')).toBe(false);
        expect(field().value).toBe('The duke');
        await settle(20_000);
        expect(server.lines()).toEqual([]);
      });

      it('says nothing about a line that is deleted there if its text was taken back here', async () => {
        await render(PHONE);
        await goLive('The duke');
        await type('');
        await hear(() => server.setLine(server.lines()[0].id, null));
        expect(host.querySelector('app-journal-line-field .state')).toBeNull();
        expect(hasButton('Done')).toBe(false);
      });

      it('leaves an empty field as well when another line is live there now', async () => {
        await render(PHONE);
        await goLive('The duke');
        await hear(() => server.addLine(7, { text: 'A bell', audience: { kind: 'ALL' }, live: true, key: 'there' }).subscribe());
        expect(field().value).toBe('');
        expect(says('Live: everyone sees what you type')).toBe(false);
        expect(rows()).toEqual(['The duke', 'LiveA bell']);
      });
    });

    it('goes on while the page is still the one from before the line', async () => {
      await render(PHONE);
      const before = await firstValueFrom(server.getGmPage(7, 's6'));
      server.getGmPage.mockImplementation(() => of(before));
      await goLive('Something');
      await hear();
      expect(says('Live: everyone sees what you type')).toBe(true);
      await type('Something climbs');
      await settle(400);
      expect(server.lines()[0]).toMatchObject({ text: 'Something climbs', live: true });
    });

    it('goes on after a pause, for which the page has the line as not live', async () => {
      await render(PHONE);
      await goLive('Something');
      const { id } = server.lines()[0];
      await hear(() => server.setLine(id, { live: false }));
      expect(says('Live: everyone sees what you type')).toBe(true);
      server.setLine(id, { live: true });
      await type('Something climbs');
      await settle(400);
      expect(server.lines()[0]).toMatchObject({ text: 'Something climbs', live: true });
    });

    it('goes on after a short loss of the connection', async () => {
      await render(PHONE);
      await goLive('S');
      server.next.push('lost', 0);
      await type('Something');
      await settle(400);
      await type('Something climbs');
      expect(says('Not sent.')).toBe(true);
      await settle(5000);
      await hear();
      expect(says('Live: everyone sees what you type')).toBe(true);
      expect(server.lines()).toMatchObject([{ text: 'Something climbs', live: true }]);
      await press('Done');
      expect(server.lines()).toMatchObject([{ text: 'Something climbs', live: false }]);
    });

    it('says what did not reach the players, and saves it after a reload', async () => {
      await render(PHONE);
      await goLive('S');
      server.next.push(0);
      await type('Something');
      await settle(400);
      expect(says('Not sent. Your text is still here.')).toBe(true);

      window.dispatchEvent(new Event('pagehide'));
      server.next.push(0, 0, 0);
      await comeBack();
      server.next.length = 0;
      await hear();
      expect(server.lines()).toHaveLength(1);
      expect(server.lines()[0]).toMatchObject({ text: 'Something', live: false });
    });
  });

  describe('the recap', () => {
    beforeEach(() => tonight([line('a', 'Four notes'), line('b', 'Silas lies.', { audience: { kind: 'GM' } })]));
    const recap = () => host.querySelector<HTMLTextAreaElement>('app-journal-part-editor textarea')!;
    const page = () => server.pages.get('s6')!;

    it('begins with the lines for everyone, is for the GM only, and ends the session with the save', async () => {
      await render(PHONE);
      await type('Half a sentence');
      await press('End session');
      expect(recap().value).toBe('Four notes');
      expect(server.lines().at(-1)).toMatchObject({ text: 'Half a sentence', audience: { kind: 'GM' } });

      const order: string[] = [];
      server.updatePage.mockImplementationOnce((campaignId, id, request) => {
        order.push('save');
        return server.updatePage(campaignId, id, request);
      });
      server.stopSession.mockImplementationOnce(() => {
        order.push('end');
        return server.stopSession();
      });
      await press('Save and end session');
      expect(order).toEqual(['save', 'end']);
      expect(page()).toMatchObject({ session: { running: false }, parts: [{ text: 'Four notes', audience: { kind: 'GM' } }] });
      expect(field()).toBeNull();
      expect(says('Lines from the evening')).toBe(true);
    });

    it('names what was on the table in words, and saves the links', async () => {
      server.pages.set('odile', gmJournalPage('odile', { title: 'Odile Marrow', audience: { kind: 'ALL' } }));
      server.pages.set('s6', { ...page(), shown: [{ id: 'odile', kind: 'PERSON', title: 'Odile Marrow' }] });
      await render(PHONE);
      await press('End session');
      expect(recap().value).toBe('Four notes\n\nYou saw [[Odile Marrow]].');

      await type(`${recap().value} She lied.`, recap());
      await press('Save and end session');
      expect(page().parts[0].text).toBe('Four notes\n\nYou saw [Odile Marrow](page:odile). She lied.');
    });

    it('is read from its top, however far down the GM was in the lines', async () => {
      await render(PHONE);
      host.querySelector('.main')!.scrollTop = 240;
      await press('End session');
      await press('Save and end session');
      expect(page().session?.running).toBe(false);
      expect(host.querySelector('.main')!.scrollTop).toBe(0);
    });

    it('takes the lines along that still wait, before the session ends', async () => {
      await render(PHONE);
      await press('End session');
      TestBed.inject(LineDrafts).put(7, { key: 'late', pageId: 's6', at: Date.now(), text: 'The last word', audience: { kind: 'GM' }, step: 1 });
      await press('Save and end session');
      expect(server.lines().map(({ text }) => text)).toContain('The last word');
      expect(server.stopSession).toHaveBeenCalledOnce();
    });

    it('can stay empty, which only ends the session', async () => {
      await render(PHONE);
      await press('End session');
      await type('', recap());
      await press('Save and end session');
      expect(page()).toMatchObject({ session: { running: false }, parts: [] });
      expect(says('Lines from the evening')).toBe(true);
    });

    it('lets the session go on with "Cancel", without a question or a draft', async () => {
      await render(PHONE);
      await press('End session');
      await press('Cancel');
      expect(page().session!.running).toBe(true);
      expect(field()).not.toBeNull();
      expect(says('aren’t saved')).toBe(false);
    });

    it('goes on with one that was begun, with the lines since then', async () => {
      await render(PHONE);
      await press('End session');
      await type('Bells rang.', recap());
      await comeBack();
      await type('Nib is missing.');
      await press('Everyone');
      await press('End session');
      expect(recap().value).toBe('Bells rang.\n\nNib is missing.');
    });

    it('has "End session" in a bar above the lines, which goes with it', async () => {
      const hasBar = () => host.querySelector('app-journal-page-view')!.classList.contains('is-running');
      await render(LAPTOP);
      expect(hasBar()).toBe(true);
      await press('End session');
      await press('Save and end session');
      expect(hasBar()).toBe(false);
    });

    describe('of a session that stood beside the list by itself', () => {
      beforeEach(async () => {
        await render(LAPTOP, null);
        await press('End session');
      });
      const expectRecap = () => {
        expect(host.querySelector('.main h1')!.textContent).toBe('Session 6');
        expect(host.querySelector('.main .part')!.textContent).toContain('Four notes');
        expect(message()).toContain('The recap is GM only.');
      };

      it('is what the GM sees once it is saved', async () => {
        await press('Save and end session');
        expectRecap();
        await hear();
        expectRecap();
      });

      it('is so too if the session had ended without an answer', async () => {
        server.stopSession.mockImplementationOnce(() => {
          server.next.push('lost');
          return server.stopSession();
        });
        await press('Save and end session');
        await hear();
        await press('Try again');
        expectRecap();
      });

      it('is left with "Cancel" for the lines', async () => {
        await press('Cancel');
        expect(field()).not.toBeNull();
        expect(rows()).toEqual(['Four notes', 'Silas lies.']);
      });
    });

    it('stays open if the session could not be ended', async () => {
      await render(PHONE);
      await press('End session');
      server.stopSession.mockImplementationOnce(() => {
        server.next.push(503);
        return server.stopSession();
      });
      await press('Save and end session');
      expect(says('Couldn’t end the session.')).toBe(true);
      expect(page().parts).toHaveLength(1);

      await press('Try again');
      expect(page().session!.running).toBe(false);
      expect(page().parts).toHaveLength(1);
      expect(recap()).toBeNull();
    });

    describe('that only the GM sees', () => {
      const EVERYONE = { kind: 'ALL' };
      const recapAudience = () => page().parts[0].audience;
      const share = () => button('Share with everyone');
      async function endSession(width = PHONE): Promise<void> {
        await render(width);
        await press('End session');
        await press('Save and end session');
      }

      it('says so once it is saved, and gives it to everyone with one tap, and back with "Undo"', async () => {
        await endSession();
        expect(message()).toContain('The recap is GM only.');
        expect(hasButton('Undo')).toBe(false);
        expect(recapAudience()).toEqual({ kind: 'GM' });

        const seen = seenOn(server.pageAsSent('s6'));
        await press('Share with everyone');
        expect(server.setAudience).toHaveBeenCalledExactlyOnceWith(7, { type: 'PART', id: page().parts[0].id, audience: EVERYONE, openPage: true, seen });
        expect(recapAudience()).toEqual(EVERYONE);
        expect(message()).toContain('Everyone can see the recap now.');
        await press('Undo');
        expect(recapAudience()).toEqual({ kind: 'GM' });
      });

      it('says so until the GM does something, and again after a look into the window', async () => {
        await endSession();
        await settle(60_000);
        await hear();
        expect(message()).toContain('The recap is GM only.');

        await press('Who sees the recap');
        expect(document.querySelectorAll('.message')).toHaveLength(0);
        await press('Who sees the recap: GM only');
        expect(message()).toContain('The recap is GM only.');
        await press('Edit');
        await press('Cancel');
        expect(message()).toBe('');
      });

      it.each([['leaves', 'Journal'], ['shows the page', 'Show']])('says it no more once the GM %s', async (_, words) => {
        await endSession();
        await press(words);
        expect(hasButton('Share with everyone')).toBe(false);
      });

      describe('with lines hidden in it', () => {
        const readByPlayers = () => page().parts.filter(({ audience }) => audience.kind === 'ALL').map(({ text }) => text);
        const end = (fate: 503 | 'slow') => server.stopSession.mockImplementationOnce(() => {
          server.next.push(fate);
          return server.stopSession();
        });
        const refuseTheEnd = () => end(503);
        const afterOneShared = (then: () => void) => server.setAudience.mockImplementationOnce((campaignId, request) => server.setAudience(campaignId, request).pipe(tap(then)));
        /** With each try those that were given before go along first. */
        const refuseAfter = (count: number) => {
          const setAudience = server.setAudience.getMockImplementation()!;
          for (let i = 1; i < count; i++) server.setAudience.mockImplementationOnce(setAudience);
          afterOneShared(() => server.next.push(403));
        };
        const refuseAfterOne = () => refuseAfter(1);
        const areaWith = (text: string) => (all('app-journal-part-editor textarea') as HTMLTextAreaElement[]).find(({ value }) => value.includes(text))!;
        async function hide(text: string): Promise<void> {
          const area = areaWith(text);
          const start = area.value.indexOf(text);
          area.focus();
          area.setSelectionRange(start, start + text.length);
          await settle();
          await press('Hide the selected lines');
        }

        beforeEach(async () => {
          await render(PHONE);
          await press('End session');
        });

        it.each([
          ['at its start', 'Silas lies.\n\nFour notes', ['Four notes']],
          ['at its end', 'Four notes\n\nSilas lies.', ['Four notes']],
          ['in its middle', 'Four notes\n\nSilas lies.\n\nThe bridge is gone.', ['Four notes', 'The bridge is gone.']],
        ])('gives everyone the rest, and takes that back with "Undo": %s', async (_, text, rest) => {
          await type(text, recap());
          await hide('Silas lies.');
          await press('Save and end session');
          expect(message()).toContain('The recap is GM only.');
          expect(readByPlayers()).toEqual([]);

          await press('Share with everyone');
          expect(message()).toContain('Everyone can see the recap now.');
          expect(readByPlayers()).toEqual(rest);
          await press('Undo');
          expect(message()).toContain('The recap is hidden from everyone.');
          expect(readByPlayers()).toEqual([]);
        });

        it.each<[string, () => void]>([
          ['the second was refused', () => refuseAfterOne()],
          ['the answer for the first was lost', () => server.next.push('lost')],
        ])('says so if only some of the rest was shared, and takes nothing back once all of it is: %s', async (_, fail) => {
          await type('Ask [[Silas]].\n\nSilas lies.\n\nThe bridge is gone.', recap());
          await hide('Silas lies.');
          await press('Save and end session');
          fail();
          await press('Share with everyone');
          expect(message()).toContain('Only a part of the recap was shared.');
          expect(readByPlayers()).toEqual(['Ask [Silas](page:silas).']);

          await press('Share with everyone');
          expect(message()).toContain('Everyone can see the recap now.');
          expect(message()).toContain('Everyone can read “Silas” in it, but can’t open that page.');
          expect(hasButton('Undo')).toBe(false);
          expect(readByPlayers()).toEqual(['Ask [Silas](page:silas).', 'The bridge is gone.']);
        });

        it('says so again for each part that is still left, and in the end what the links in all of them give away', async () => {
          await type('Ask [[Silas]].\n\nSilas lies.\n\nThe bridge is gone.\n\nNib lies.\n\nBells rang.', recap());
          await hide('Silas lies.');
          await hide('Nib lies.');
          await press('Save and end session');
          for (const count of [1, 2]) {
            refuseAfter(count);
            await press('Share with everyone');
            expect(message()).toContain('Only a part of the recap was shared.');
            expect(readByPlayers()).toHaveLength(count);
          }
          await press('Share with everyone');
          expect(message()).toContain('Everyone can see the recap now. Everyone can read “Silas” in it, but can’t open that page.');
          expect(readByPlayers()).toEqual(['Ask [Silas](page:silas).', 'The bridge is gone.', 'Bells rang.']);
        });

        it('says so too if the page has changed since the first of them', async () => {
          await type('Four notes\n\nSilas lies.\n\nThe bridge is gone.', recap());
          await hide('Silas lies.');
          await press('Save and end session');
          afterOneShared(() => server.pages.set('s6', { ...page(), audience: { kind: 'SOME', userIds: [11] } }));
          await press('Share with everyone');
          expect(message()).toContain('Only a part of the recap was shared: the page has changed in the meantime. Check it, then share again.');
          await press('Share with everyone');
          expect(page().audience).toEqual(EVERYONE);
          expect(readByPlayers()).toEqual(['Four notes', 'The bridge is gone.']);
        });

        it.each<[string, number, JournalAudience]>([
          ['the first of them was hidden', 0, { kind: 'GM' }],
          ['the first of them was left to one player', 0, { kind: 'SOME', userIds: [11] }],
          ['the rest was given to one player', 2, { kind: 'SOME', userIds: [11] }],
        ])('offers nothing more if %s since', async (_, changed, audience) => {
          await type('Four notes\n\nSilas lies.\n\nThe bridge is gone.', recap());
          await hide('Silas lies.');
          await press('Save and end session');
          refuseAfterOne();
          await press('Share with everyone');
          server.pages.set('s6', { ...page(), parts: page().parts.map((part, i) => (i === changed ? { ...part, audience } : part)) });
          await press('Share with everyone');
          expect(message()).toBe('Not shared: this has changed in the meantime. Check it, then share again.');
          expect(page().parts.map(part => part.audience)).toEqual([EVERYONE, { kind: 'GM' }, { kind: 'GM' }].map((as, i) => (i === changed ? audience : as)));
        });

        it('does not say that nothing has changed if the page is open again, but not all that was given before', async () => {
          await type('Four notes\n\nSilas lies.\n\nThe bridge is gone.\n\nNib lies.\n\nBells rang.', recap());
          await hide('Silas lies.');
          await hide('Nib lies.');
          await press('Save and end session');
          for (const count of [1, 2]) {
            refuseAfter(count);
            await press('Share with everyone');
            expect(readByPlayers()).toHaveLength(count);
          }
          server.pages.set('s6', { ...page(), audience: { kind: 'SOME', userIds: [11] } });
          await press('Share with everyone');
          expect(message()).toContain('Only a part of the recap was shared: the page has changed in the meantime. Check it, then share again.');
          refuseAfterOne();
          await press('Share with everyone');
          expect(message()).toBe('Couldn’t share the recap.');
          expect(readByPlayers()).toEqual(['Four notes']);
        });

        it.each<[string, () => Promise<void>, string]>([
          ['hidden', () => hide('The bridge is gone.'), 'The bridge is gone.'],
          ['written and hidden', async () => {
            await type('Nib did it.', areaWith('The bridge is gone.'));
            await hide('Nib did it.');
          }, 'Nib did it.'],
          ['written', () => type('Nib did it.', areaWith('The bridge is gone.')), 'Nib did it.'],
        ])('is shared as it was with the tap: what is %s before all of it is answered waits in the editor', async (_, change, text) => {
          await type('Four notes\n\nSilas lies.\n\nThe bridge is gone.', recap());
          await hide('Silas lies.');
          await press('Save and end session');
          server.setAudience.mockImplementationOnce((campaignId, request) => server.setAudience(campaignId, request).pipe(delay(1000)));
          await press('Share with everyone');
          // The news of it is quicker than the answer, so the editor knows who can see the page.
          await hear();
          await press('Edit');
          await change();
          await press('Save');
          await settle(1100);

          expect(readByPlayers()).toEqual(['Four notes', 'The bridge is gone.']);
          expect(says('Not saved: who can see this page has changed.')).toBe(true);
          expect(areaWith(text)).toBeDefined();
        });

        it('does not wait for good for the second answer', async () => {
          await type('Four notes\n\nSilas lies.\n\nThe bridge is gone.', recap());
          await hide('Silas lies.');
          await press('Save and end session');
          afterOneShared(() => server.next.push('silent'));
          await press('Share with everyone');
          expect(message()).toBe('');
          await settle(ANSWER_TIMEOUT_MS);
          expect(message()).toContain('Only a part of the recap was shared.');
          await press('Share with everyone');
          expect(readByPlayers()).toEqual(['Four notes', 'The bridge is gone.']);
        });

        it('goes on where it stopped if it is refused again while the page opens', async () => {
          await type('Four notes\n\nSilas lies.\n\nThe bridge is gone.', recap());
          await hide('Silas lies.');
          await press('Save and end session');
          afterOneShared(() => server.pages.set('s6', { ...page(), audience: { kind: 'SOME', userIds: [11] } }));
          await press('Share with everyone');
          refuseAfterOne();
          await press('Share with everyone');
          expect(message()).toContain('Only a part of the recap was shared.');
          await press('Share with everyone');
          expect(page().audience).toEqual(EVERYONE);
          expect(readByPlayers()).toEqual(['Four notes', 'The bridge is gone.']);
        });

        it.each<[string, () => unknown, string]>([
          ['the save', () => server.next.push('slow'), 'Save and end session'],
          ['the end', () => end('slow'), 'Save and end session'],
          ['the second try to end it', () => end('slow'), 'Try again'],
        ])('stays open with what was hidden during %s, and offers nothing until that is saved, too', async (_, slowDown, words) => {
          await type('Four notes\n\nSilas lies.', recap());
          if (words === 'Try again') {
            refuseTheEnd();
            await press('Save and end session');
          }
          slowDown();
          await press(words);
          await hide('Silas lies.');
          await settle(1000);
          expect(page().session!.running).toBe(false);
          expect(recap().value).toBe('Four notes');
          expect(hasButton('Share with everyone')).toBe(false);

          await press('Save');
          expect(message()).toContain('The recap is GM only.');
          await press('Share with everyone');
          expect(readByPlayers()).toEqual(['Four notes']);
        });

        it('offers nothing while what was hidden during the save is only a draft, because the GM went elsewhere', async () => {
          await type('Four notes\n\nSilas lies.', recap());
          server.next.push('slow');
          await press('Save and end session');
          await hide('Silas lies.');
          for (const pageId of ['silas', 's6']) {
            fixture.componentInstance.way.set({ at: { kind: 'page', pageId }, trail: [] });
            await settle();
          }
          await settle(1000);
          expect(page().session!.running).toBe(false);
          expect(says('aren’t saved')).toBe(true);
          expect(hasButton('Share with everyone')).toBe(false);

          await press('Continue');
          await press('Save');
          await press('Share with everyone');
          expect(readByPlayers()).toEqual(['Four notes']);
        });

        it('offers nothing if some of the rest was given to somebody while it was written', async () => {
          await type('Four notes\n\nSilas lies.\n\nThe bridge is gone.', recap());
          await hide('Silas lies.');
          await press('Who sees this part', all('app-journal-part-editor')[0]);
          await press('Everyone', document.querySelector('.popover')!);
          refuseTheEnd();
          await press('Save and end session');
          // Until what the save has said is gone.
          await settle(20_000);
          await press('Try again');
          expect(page().session!.running).toBe(false);
          expect(readByPlayers()).toEqual(['Four notes']);
          expect(message()).toBe('');
        });

        it('offers nothing if all of it is hidden, unless that was undone', async () => {
          await hide('Four notes');
          await press('Undo');
          await press('Save and end session');
          expect(message()).toContain('The recap is GM only.');

          await comeBack();
          tonight([line('a', 'Four notes')]);
          await comeBack();
          await press('End session');
          await hide('Four notes');
          await press('Save and end session');
          expect(page().parts).toHaveLength(1);
          expect(message()).not.toContain('GM only');
        });

        it.each([['some of it', 'Silas lies.\n\nFour notes', 2], ['all of it', 'Silas lies.', 1]])('offers nothing after another start, when it is not known what was hidden: %s', async (_, text, count) => {
          await type(text, recap());
          await hide('Silas lies.');
          refuseTheEnd();
          await press('Save and end session');
          await press('Cancel');
          await press('End session');
          await press('Save and end session');
          expect(page()).toMatchObject({ session: { running: false } });
          expect(page().parts).toHaveLength(count);
          expect(readByPlayers()).toEqual([]);
          expect(message()).not.toContain('GM only');
        });

        it('offers nothing after another start either if all of it was hidden only then', async () => {
          for (const isHidden of [false, true]) {
            if (isHidden) await hide('Four notes');
            refuseTheEnd();
            await press('Save and end session');
            await press('Cancel');
            await press('End session');
          }
          await press('Save and end session');
          expect(page().session!.running).toBe(false);
          expect(page().parts).toHaveLength(1);
          expect(hasButton('Share with everyone')).toBe(false);
        });

        it('has no sign that takes the hidden lines for the recap', async () => {
          await type('Silas lies.\n\nFour notes', recap());
          await hide('Silas lies.');
          await press('Save and end session');
          expect(hasButton('Who sees the recap')).toBe(false);
          expect(all('.part button').map(sign => sign.getAttribute('aria-label'))).toEqual(['Who sees this part: GM only', 'Who sees this part: GM only']);
        });
      });

      it('has the same name after it was shared, also beside another part', async () => {
        await render(PHONE);
        await press('End session');
        await press('Add a part');
        await type('Silas is the thief.', all('app-journal-part-editor textarea').at(-1) as HTMLTextAreaElement);
        await press('Save and end session');
        expect(message()).toContain('The recap is GM only.');
        await press('Share with everyone');
        expect(message()).toContain('Everyone can see the recap now.');
        expect(page().parts.map(({ audience }) => audience.kind)).toEqual(['ALL', 'GM']);
      });

      it('is offered again if it was refused, but not to the second of two taps', async () => {
        await endSession();
        server.next.push(403);
        clickOnce(share());
        await settle();
        expect(message()).toContain('Couldn’t share the recap.');
        clickAgain(share(), 'finger');
        await settle();
        expect(server.setAudience).toHaveBeenCalledOnce();
        await settle(60_000);
        await press('Share with everyone');
        expect(recapAudience()).toEqual(EVERYONE);
      });

      it.each(['finger', 'mouse'] as const)('is shared once by two taps, and not taken back by the second: %s', async by => {
        await endSession();
        const at = share();
        clickOnce(at);
        await settle();
        clickAgain(hasButton('Undo') ? button('Undo') : at, by);
        await settle();
        expect(server.setAudience).toHaveBeenCalledOnce();
        expect(recapAudience()).toEqual(EVERYONE);
      });

      it('is not shared by a tap that was meant for what stood there before, or by Enter that is held down', async () => {
        await render(PHONE);
        await press('End session');
        clickOnce(button('Save and end session'));
        await settle();
        clickNow(share());
        await settle();
        expect(server.setAudience).not.toHaveBeenCalled();
        expect(pressKey(share(), { repeat: true }).defaultPrevented).toBe(true);
        expect(pressKey(share(), {}).defaultPrevented).toBe(false);
      });

      it('is not shared by a finger that was on its way when a slow save was answered', async () => {
        await render(PHONE);
        await press('End session');
        server.next.push('slow');
        await press('Save and end session');
        await settle(1000);
        clickNow(share());
        await settle();
        expect(server.setAudience).not.toHaveBeenCalled();
      });

      it.each<[string, () => Partial<GmJournalPage>]>([
        ['who has the page', () => ({ audience: { kind: 'SOME', userIds: [11] } })],
        ['the recap', () => ({ parts: page().parts.map(part => ({ ...part, text: 'Silas lies.' })) })],
      ])('is not shared if %s has changed since', async (_, changed) => {
        await endSession();
        server.pages.set('s6', { ...page(), ...changed() });
        await press('Share with everyone');
        expect(recapAudience()).toEqual({ kind: 'GM' });
        expect(message()).toContain('Not shared: this has changed in the meantime. Check it, then share again.');
        await press('Share with everyone');
        expect(message()).toContain('Everyone can see the recap now');
        expect(page()).toMatchObject({ audience: EVERYONE, parts: [{ audience: EVERYONE }] });
      });

      it('finds out what happened if the answer was lost, and says that nothing arrived', async () => {
        await endSession();
        server.next.push('lost');
        await press('Share with everyone');
        expect(recapAudience()).toEqual(EVERYONE);
        expect(message()).toContain('Everyone can see the recap now.');

        await comeBack();
        tonight([line('a', 'Four notes')]);
        await comeBack();
        await press('End session');
        await press('Save and end session');
        server.next.push(0);
        await press('Share with everyone');
        expect(recapAudience()).toEqual({ kind: 'GM' });
        expect(message()).toContain('Couldn’t share the recap.');
      });

      it('does not say so any more once somebody has it from another device', async () => {
        await endSession();
        await hear(() => server.pages.set('s6', { ...page(), parts: page().parts.map(part => ({ ...part, audience: { kind: 'SOME', userIds: [12] } })) }));
        expect(message()).not.toContain('GM only');
        expect(hasButton('Share with everyone')).toBe(false);
      });

      it('offers nothing once it was deleted on another device', async () => {
        await endSession();
        await hear(() => server.pages.set('s6', { ...page(), parts: [] }));
        expect(hasButton('Share with everyone')).toBe(false);
      });

      it('says nothing at the second try either if everyone has it already', async () => {
        await render(PHONE);
        await press('End session');
        await press('Who sees this part');
        await press('Everyone', document.querySelector('.popover')!);
        server.stopSession.mockImplementationOnce(() => {
          server.next.push(503);
          return server.stopSession();
        });
        await press('Save and end session');
        await settle(20_000);
        await press('Try again');
        expect(page().session!.running).toBe(false);
        expect(message()).toBe('');
      });

      it('says so too if the GM went back to the lines before the session ended', async () => {
        await render(PHONE);
        await press('End session');
        server.stopSession.mockImplementationOnce(() => {
          server.next.push(503);
          return server.stopSession();
        });
        await press('Save and end session');
        await press('Cancel');
        await press('End session');
        await press('Save and end session');
        expect(page().session!.running).toBe(false);
        expect(message()).toContain('The recap is GM only.');
      });

      it('says so too when the session ends only at the second try, or had ended without an answer', async () => {
        await render(PHONE);
        await press('End session');
        server.stopSession.mockImplementationOnce(() => {
          server.next.push('lost');
          return server.stopSession();
        });
        await press('Save and end session');
        expect(says('Couldn’t end the session.')).toBe(true);
        expect(message()).not.toContain('GM only');
        await press('Try again');
        expect(message()).toContain('The recap is GM only.');
      });

      it('says so too for one that is written later', async () => {
        server.pages.set('s6', { ...page(), session: { number: 6, running: false } });
        await render(LAPTOP);
        await press('Write the recap');
        await press('Save');
        expect(message()).toContain('The recap is GM only.');
      });

      it('says nothing about an empty one, or one that was given to everyone while it was written', async () => {
        await render(PHONE);
        await press('End session');
        await type('', recap());
        await press('Save and end session');
        expect(message()).not.toContain('GM only');

        await comeBack();
        tonight([line('a', 'Four notes')]);
        await comeBack();
        await press('End session');
        await press('Who sees this part');
        await press('Everyone', document.querySelector('.popover')!);
        await press('Save and end session');
        expect(recapAudience()).toEqual(EVERYONE);
        expect(message()).not.toContain('GM only');
      });
    });

    it('takes what is on the table with the session', async () => {
      server.pages.set('odile', gmJournalPage('odile', { title: 'Odile Marrow', audience: { kind: 'ALL' } }));
      server.table = { pageId: 'odile', kind: 'PERSON', title: 'Odile Marrow', since: '1' };
      await render(PHONE);
      live.hear({ table: server.table });
      await settle();
      const { shown } = TestBed.inject(GameTable);
      expect(shown()?.pageId).toBe('odile');
      await press('End session');
      await press('Save and end session');
      expect(shown()).toBeNull();
    });

    it('can be written later, too', async () => {
      server.pages.set('s6', { ...page(), session: { number: 6, running: false } });
      await render(LAPTOP);
      await press('Write the recap');
      expect(recap().value).toBe('Four notes');
      await press('Save');
      expect(server.stopSession).not.toHaveBeenCalled();
      expect(hasButton('Edit')).toBe(true);
    });
  });

  it.each([['tonight’s begins at its end, where the last line stands', TODAY, 900], ['one that somebody forgot to end begins at its top', '2026-01-08', 0]])('%s', async (_, date, scrollTop) => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900);
    tonight([line('a', 'Four notes')], date);
    await render(PHONE);

    expect(host.querySelector('.main')!.scrollTop).toBe(scrollTop);
  });

  it('has what is on the table above it on a phone', async () => {
    TestBed.overrideProvider(ScreenLayout, { useValue: { isPhone: signal(true) } });
    await render(PHONE);
    live.hear({ table: { pageId: 'silas', kind: 'PERSON', title: 'Silas', since: '1' } });
    await settle();

    expect(host.querySelector('.main app-journal-table-strip')!.textContent).toContain('Silas');
  });

  it('that somebody forgot to end does not stand in the way of the next', async () => {
    tonight([line('a', 'Four notes')], '2026-01-08');
    await render(LAPTOP);
    expect(says('Session 6 has been running since January 8.')).toBe(true);
    expect(all('app-journal-list app-journal-row').map(row => row.textContent!.trim())).toContain('Session 6January 8');

    await press('Start session 7', host.querySelector('app-journal-list')!);
    expect(server.pages.get('s6')!.session!.running).toBe(false);
    expect(host.querySelector('.main h1')!.textContent).toBe('Session 7');
  });
});
