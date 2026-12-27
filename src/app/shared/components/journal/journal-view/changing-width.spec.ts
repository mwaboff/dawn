import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { delay } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { JournalService } from '../../../services/journal.service';
import { fakeJournalLive } from '../../../testing/fake-journal-live';
import { FakeJournalServer } from '../../../testing/fake-journal-server';
import { ALL, gmJournalPage } from '../../../testing/journal-samples';
import { LAPTOP, PHONE, button } from '../../../testing/journal-screen';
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
        { provide: JournalLive, useValue: fakeJournalLive() },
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
