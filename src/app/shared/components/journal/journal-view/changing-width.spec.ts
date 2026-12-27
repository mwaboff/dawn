import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { delay } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { JournalService } from '../../../services/journal.service';
import { FakeJournalLive, fakeJournalLive } from '../../../testing/fake-journal-live';
import { FakeJournalServer } from '../../../testing/fake-journal-server';
import { ALL, gmJournalPage } from '../../../testing/journal-samples';
import { LAPTOP, PHONE, button } from '../../../testing/journal-screen';
import { stubDrawing } from '../../../testing/picture-drawing';
import { installResizeObserverStub } from '../../../testing/resize-observer.stub';
import { JournalLive } from '../journal-live.service';
import { JOURNAL_START, JournalWay } from '../journal-place';
import { toDay } from '../session/session-days';
import { GameTable } from '../table/game-table.service';
import { JournalView } from './journal-view';

@Component({
  imports: [JournalView],
  template: `
    <app-journal-view [campaignId]="7" [source]="{ role: 'gm' }" [notes]="{ content: notes, isEmpty: false }" [(way)]="way" />
    <ng-template #notes>The GM’s own notes <textarea class="own-notes"></textarea></ng-template>
  `,
})
class Host {
  readonly way = signal<JournalWay>(JOURNAL_START);
}

/** As when a tablet is turned, or a window is made smaller. */
describe('A Journal that gets another width', () => {
  let server: FakeJournalServer;
  let live: FakeJournalLive;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;
  let width: number;
  let observers: ReturnType<typeof installResizeObserverStub>;

  const one = <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector);
  const main = () => one('.main')!;
  const says = (text: string) => host.textContent!.includes(text);

  async function settle(ms = 300): Promise<void> {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  }

  async function render(at: number): Promise<void> {
    width = at;
    fixture = TestBed.createComponent(Host);
    host = fixture.nativeElement;
    document.body.append(host);
    await settle();
  }

  async function press(name: string, within?: ParentNode): Promise<void> {
    button(name, within).click();
    await settle();
  }

  async function type(box: HTMLInputElement | HTMLTextAreaElement, text: string): Promise<void> {
    box.focus();
    box.value = text;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }

  /** Before the server could answer anything, and then after that. */
  async function resize(to: number, check: () => void): Promise<void> {
    width = to;
    observers.triggerAll();
    await settle(0);
    check();
    await settle();
    check();
  }

  function beginSession(): void {
    server.pages.set('s6', gmJournalPage('s6', {
      kind: 'SESSION', title: 'Session 6', session: { number: 6, date: toDay(new Date()), running: true }, audience: ALL, parts: [], lines: [], shown: [],
    }));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    observers = installResizeObserverStub();
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    server = new FakeJournalServer();
    live = fakeJournalLive();
    server.players = [{ userId: 7, name: 'sam', characterNames: ['Tam Reed'] }];
    server.pages.set('silas', gmJournalPage('silas', { title: 'Silas', audience: ALL }));
    const getGmPage = server.getGmPage.getMockImplementation()!;
    server.getGmPage.mockImplementation((...args) => getGmPage(...args).pipe(delay(100)));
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
    vi.unstubAllGlobals();
  });

  /** From each width to the other and back again. */
  describe.each([[LAPTOP, PHONE], [PHONE, LAPTOP]])('from %i px to %i px and back', (from, to) => {
    async function turnTwice(check: () => void): Promise<void> {
      await resize(to, check);
      await resize(from, check);
      await resize(to, check);
    }

    it('goes on as a player, whose view was opened from the list', async () => {
      await render(from);
      await press('More');
      await press('Tam Reed');
      await turnTwice(() => {
        expect(says('As Tam Reed sees it')).toBe(true);
        expect(says('own notes')).toBe(false);
      });
    });

    it('keeps a page', async () => {
      await render(from);
      await press('People');
      await press('Silas', main());
      await turnTwice(() => expect(main().querySelector('h1')!.textContent).toBe('Silas'));
    });

    it('keeps a search', async () => {
      await render(from);
      await type(one('input[type=search]')!, 'Silas');
      await turnTwice(() => {
        expect(one<HTMLInputElement>('input[type=search]')?.value).toBe('Silas');
      });
    });

    it('keeps what is written in the editor', async () => {
      await render(from);
      await press('People');
      await press('Silas', main());
      await press('Edit');
      const box = one<HTMLTextAreaElement>('app-journal-page-editor textarea')!;
      await type(box, 'Barrels');
      await turnTwice(() => {
        expect(one('app-journal-page-editor textarea')).toBe(box);
        expect(document.activeElement).toBe(box);
        expect(box.value).toBe('Barrels');
      });
    });

    it('keeps tonight’s session with the line that is being written', async () => {
      beginSession();
      await render(from);
      if (from === PHONE) await press('Tonight');
      const box = one<HTMLTextAreaElement>('app-journal-line-field textarea')!;
      await type(box, 'The bridge is gone.');
      await turnTwice(() => {
        expect(main().querySelector('h1')?.textContent).toBe('Session 6');
        expect(one('app-journal-line-field textarea')).toBe(box);
        expect(document.activeElement).toBe(box);
        expect(box.value).toBe('The bridge is gone.');
      });
    });
  });

  it.each([
    ['the notes', () => undefined, '.own-notes'],
    ['tonight’s session', beginSession, 'app-journal-line-field textarea'],
  ])('keeps %s beside the list, also if nobody is doing anything', async (_, begin, shown) => {
    begin();
    await render(LAPTOP);
    expect(document.activeElement).toBe(document.body);
    await resize(PHONE, () => expect(one(shown)).not.toBeNull());
  });

  describe('beside tonight’s session', () => {
    const field = () => one<HTMLTextAreaElement>('app-journal-line-field textarea')!;
    const search = () => type(one('input[type=search]')!, 'Silas');

    beforeEach(async () => {
      beginSession();
      await render(LAPTOP);
    });

    async function writeLive(): Promise<void> {
      field().focus();
      await settle();
      await press('Write live for everyone');
      await type(field(), 'The ferryman turns round');
      await settle(1000);
      expect(server.lines()[0]).toMatchObject({ text: 'The ferryman turns round', live: true });
    }

    it.each([['with the cursor in it', false], ['also while the GM searches for something', true]])('goes on with a line that everyone reads along, %s', async (_, isSearching) => {
      await writeLive();
      if (isSearching) await search();
      const saves = server.editLine.mock.calls.length;
      for (const to of [PHONE, LAPTOP, PHONE]) {
        await resize(to, () => expect(says('Live: everyone sees what you type')).toBe(true));
      }
      expect(server.editLine).toHaveBeenCalledTimes(saves);

      await type(field(), 'The ferryman turns round and takes off his mask');
      await settle(1000);
      expect(server.lines()).toMatchObject([{ text: 'The ferryman turns round and takes off his mask', live: true }]);
    });

    it('is not led to if it was deleted while the GM looked as a player', async () => {
      await press('More');
      await press('Tam Reed');
      await resize(PHONE, () => expect(says('As Tam Reed sees it')).toBe(true));
      server.pages.delete('s6');
      live.hear();
      await settle();

      expect(says('This page was deleted.')).toBe(true);
      expect(one('app-journal-list')).not.toBeNull();
    });

    it('keeps the line that is being written, also if there are words in the search', async () => {
      await search();
      const box = field();
      await type(box, 'Half a li');
      await resize(PHONE, () => expect(document.activeElement).toBe(box));
    });

    it('keeps an open window, also if there are words in the search', async () => {
      await type(field(), 'The bridge is gone.');
      await press('GM only', one('app-journal-line-field')!);
      await search();
      await press('Who sees this line');
      const inWindow = document.activeElement;
      expect(document.querySelector('.popover')!.contains(inWindow)).toBe(true);
      await resize(PHONE, () => expect(document.activeElement).toBe(inWindow));
    });
  });

  it('keeps the window of a new map with what was typed and chosen', async () => {
    stubDrawing();
    await render(LAPTOP);
    await press('New page');
    await press('Map');
    document.body.dispatchEvent(Object.assign(new Event('drop', { cancelable: true, bubbles: true }), { dataTransfer: { files: [new File(['a'], 'a.jpg')] } }));
    await settle();
    const [popover, title] = [document.querySelector('.popover')!, document.querySelector<HTMLInputElement>('.popover input[type=text]')!];
    await type(title, 'Highwater');
    for (const to of [PHONE, LAPTOP, PHONE]) {
      await resize(to, () => expect(document.querySelector('.popover')).toBe(popover));
    }
    expect(title.value).toBe('Highwater');
    expect(popover.querySelector('img')).not.toBeNull();
    await press('Close', popover);

    expect(says('own notes')).toBe(true);
  });

  it('leads back from the view as a player to what stood beside the list', async () => {
    await render(LAPTOP);
    await press('More');
    await press('Tam Reed');
    await resize(PHONE, () => expect(says('As Tam Reed sees it')).toBe(true));
    await press('Done');

    expect(says('own notes')).toBe(true);
  });

  it('goes on as a player, whose view was opened from a page, and leads back to that', async () => {
    await render(LAPTOP);
    await press('People');
    await press('Silas', main());
    await press('More');
    await press('Tam Reed');
    await resize(PHONE, () => expect(says('As Tam Reed sees it')).toBe(true));
    expect(main().querySelector('h1')!.textContent).toBe('Silas');
    await press('Done');

    expect(main().querySelector('h1')!.textContent).toBe('Silas');
    expect(button('Edit')).not.toBeNull();
  });

  it('keeps the notes that are being written, also if there are words in the search', async () => {
    await render(LAPTOP);
    await type(one('input[type=search]')!, 'Silas');
    const box = one<HTMLTextAreaElement>('.own-notes')!;
    await type(box, 'Four notes');
    await resize(PHONE, () => expect(document.activeElement).toBe(box));
  });
});
