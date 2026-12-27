import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { JournalStatus } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { UnsavedChanges } from '../../services/unsaved-changes.service';
import { FakeJournalServer } from '../../testing/fake-journal-server';
import { gmJournalPage } from '../../testing/journal-samples';
import { JournalConnection, JournalLive } from './journal-live.service';
import { JOURNAL_START, JournalWay } from './journal-place';
import { JournalCovers, JournalView } from './journal-view/journal-view';

const PHONE = 390;
const LAPTOP = 1000;

@Component({
  imports: [JournalView],
  template: '<app-journal-view [campaignId]="7" [source]="{ role: \'gm\' }" [outside]="outside()" [(way)]="way" (covers)="covers = $event" />',
})
class Host {
  readonly outside = signal<string | null>(null);
  readonly way = signal<JournalWay>(JOURNAL_START);
  covers?: JournalCovers;
}

describe('Writing in the Journal', () => {
  const status = signal<JournalStatus | null>(null);
  const connection = signal<JournalConnection>('live');
  let server: FakeJournalServer;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;
  let view: Host;

  const one = <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector);
  const button = (text: string) => Array.from(document.querySelectorAll<HTMLElement>('button'))
    .find(element => (element.getAttribute('aria-label') ?? element.textContent!).trim().includes(text));
  const isWriting = () => one('app-journal-page-editor') !== null;
  const main = () => one('.main')!;

  async function press(text: string): Promise<void> {
    const found = button(text);
    if (!found) throw new Error(`Nothing to press: ${text}`);
    found.click();
    await fixture.whenStable();
  }

  async function type(selector: string, text: string): Promise<void> {
    const box = one<HTMLInputElement>(selector)!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function render(width: number, pageId?: string): Promise<void> {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    fixture = TestBed.createComponent(Host);
    view = fixture.componentInstance;
    if (pageId) view.way.set({ at: { kind: 'page', pageId }, trail: [] });
    host = fixture.nativeElement;
    document.body.append(host);
    await fixture.whenStable();
  }

  /** As after closing the tab. */
  async function comeBack(width: number): Promise<void> {
    fixture.destroy();
    host.remove();
    await render(width);
  }

  async function changeElsewhere(change: () => void, revision = 'later'): Promise<void> {
    change();
    status.set({ role: 'GM', revision, hasNews: false });
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    status.set(null);
    connection.set('live');
    server = new FakeJournalServer();
    server.pages.set('silas', gmJournalPage('silas', { title: 'Silas' }));
    server.pages.set('inn', gmJournalPage('inn', { title: 'The inn', kind: 'PLACE' }));
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user: signal({ id: 3 }) } },
        { provide: JournalService, useValue: server },
        { provide: JournalLive, useValue: { status, revision: computed(() => status()?.revision ?? null), connection } },
      ],
    });
  });

  afterEach(() => {
    host.remove();
    vi.restoreAllMocks();
  });

  it('makes a new page on a phone, shows it, and leads back to its section', async () => {
    await render(PHONE);
    await press('New page');
    await press('Quest');
    expect(view.covers).toBe('all');
    await type('label input', 'The bell');
    await type('textarea', 'Find it');
    await press('Save');

    expect(isWriting()).toBe(false);
    expect(view.covers).toBe('top');
    expect(main().textContent).toContain('Find it');
    await press('Back to');
    expect(one('h1')!.textContent).toBe('Quests');
  });

  it('edits a page, and shows what was saved before anything is loaded again', async () => {
    await render(LAPTOP, 'silas');
    await press('Edit');
    expect(view.covers).toBe('none');
    await type('textarea', 'Changed');
    server.getGmPage.mockClear();
    await press('Save');

    expect(main().textContent).toContain('Changed');
    expect(document.activeElement).toBe(main());
  });

  it('finds the old scroll place again when the editor closes', async () => {
    await render(PHONE, 'silas');
    main().scrollTop = 240;
    await press('Edit');
    await press('Cancel');

    expect(main().scrollTop).toBe(240);
  });

  it('closes without a request if nothing was changed', async () => {
    await render(PHONE, 'silas');
    await press('Edit');
    await press('Save');

    expect(isWriting()).toBe(false);
    expect(server.updatePage).not.toHaveBeenCalled();
  });

  describe('what was not saved', () => {
    it('is offered on its page after the GM went elsewhere', async () => {
      await render(LAPTOP, 'silas');
      await press('Edit');
      await type('textarea', 'Changed');
      await press('Places');
      expect(isWriting()).toBe(false);

      await press('People');
      await press('Silas');
      expect(one('.journal-notice')!.textContent).toContain('Your changes to this page aren’t saved.');
      expect(main().textContent).toContain('Text of silas');
      await press('Continue');
      expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('Changed');
    });

    it('is offered on the start after the tab was closed, and leads to its page', async () => {
      await render(PHONE, 'silas');
      await press('Edit');
      await type('textarea', 'Changed');
      await comeBack(PHONE);
      expect(one('.journal-notice')!.textContent).toContain('Your changes to “Silas” aren’t saved.');

      await press('Continue');
      await press('Save');
      expect(server.pages.get('silas')!.parts[0].text).toBe('Changed');
      expect(one('.journal-notice')).toBeNull();
      expect(view.way().at).toMatchObject({ kind: 'page', pageId: 'silas' });
    });

    it('is offered for a new page too, and can be discarded', async () => {
      await render(PHONE);
      await press('New page');
      await press('Person');
      await type('label input', 'Pell');
      await comeBack(PHONE);
      expect(one('.journal-notice')!.textContent).toContain('Your new page “Pell” isn’t saved.');

      await press('Discard');
      one<HTMLElement>('.dialog-btn--confirm')!.click();
      await fixture.whenStable();
      expect(one('.journal-notice')).toBeNull();
    });

    it('is taken up by "Edit" as well', async () => {
      await render(PHONE, 'silas');
      await press('Edit');
      await type('textarea', 'Changed');
      await comeBack(PHONE);
      await press('People');
      await press('Silas');
      await press('Edit');

      expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('Changed');
    });

    it('keeps nobody from signing out as long as the device has it', async () => {
      await render(PHONE, 'silas');
      await press('Edit');
      await type('textarea', 'Changed');
      expect(TestBed.inject(UnsavedChanges).text()).toBe('');

      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('QuotaExceededError');
      });
      await type('textarea', 'Changed again');
      expect(TestBed.inject(UnsavedChanges).text()).toBe('the Journal page “Silas”');
      expect(host.textContent).toContain('This device can’t keep a copy.');
    });
  });

  it('lets the GM go on with the version from another device, with their own still at hand', async () => {
    await render(PHONE, 'silas');
    await press('Edit');
    await type('textarea', 'Mine');
    server.changeElsewhere('silas', { parts: [{ id: 'part-of-silas', text: 'Theirs', audience: { kind: 'ALL' } }] });
    await press('Save');
    await press('Load the other version');
    expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('Theirs');

    await press('Cancel');
    await press('Continue');
    await press('Save');
    await press('Keep mine');
    expect(server.pages.get('silas')!.parts[0].text).toBe('Mine');
  });

  it('stays open when its page is deleted or the Journal closes', async () => {
    await render(PHONE, 'silas');
    await press('Edit');
    await type('textarea', 'Mine');
    await changeElsewhere(() => server.pages.delete('silas'));
    expect(isWriting()).toBe(true);
    connection.set('gone');
    await fixture.whenStable();
    expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('Mine');
  });

  it('says that the page was deleted once the editor has closed', async () => {
    await render(PHONE, 'silas');
    await press('Edit');
    await changeElsewhere(() => server.pages.delete('silas'));
    await press('Cancel');

    expect(one('.notice')!.textContent).toBe('This page was deleted.');
  });

  it('begins an empty Journal', async () => {
    server.pages.clear();
    await render(PHONE);
    await press('New page');
    await press('Place');

    expect(isWriting()).toBe(true);
  });

  it.each<[string, () => void]>([
    ['an ended campaign', () => (server.isEnded = true)],
    ['a Journal that is a page of its own', () => view.outside.set('Campaign')],
  ])('offers nothing to write in %s', async (_, change) => {
    server.isEnded = false;
    await render(LAPTOP, 'silas');
    expect(button('Edit')).toBeDefined();
    await changeElsewhere(change);

    expect(button('Edit')).toBeUndefined();
    expect(button('New page')).toBeUndefined();
  });

  it('makes a page for the open section', async () => {
    await render(PHONE);
    await press('Places');
    await press('+');
    await type('label input', 'The mill');
    await press('Save');

    expect([...server.pages.values()].at(-1)).toMatchObject({ kind: 'PLACE', title: 'The mill' });
  });

  it('deletes a page, and leads back', async () => {
    await render(PHONE);
    await press('People');
    server.pages.set('pell', gmJournalPage('pell', { title: 'Pell' }));
    await press('Silas');
    await press('Edit');
    await press('Delete this page');
    one<HTMLElement>('.dialog-btn--confirm')!.click();
    await fixture.whenStable();

    expect(server.pages.has('silas')).toBe(false);
    expect(isWriting()).toBe(false);
    expect(one('.notice')).toBeNull();
    expect(one('h1')!.textContent).toBe('People');
  });

  describe('about a character without a page', () => {
    const tam = { sheetId: 12, name: 'Tam Reed', className: 'Ranger', level: 3 };
    beforeEach(() => (server.characters = [tam]));

    async function openTam(): Promise<void> {
      await render(PHONE);
      await press('Characters');
      await press('Tam Reed');
    }

    it('opens an empty page, and makes it when it is saved', async () => {
      await openTam();
      expect(main().textContent).toContain('Ranger, level 3');
      expect(one('a[href="/character/12"]')).not.toBeNull();
      await press('Edit');
      await type('textarea', 'Afraid of water');
      await press('Save');

      expect([...server.pages.values()].at(-1)).toMatchObject({ kind: 'CHARACTER', character: { sheetId: 12 } });
      expect(main().textContent).toContain('Afraid of water');
      await press('Back to');
      expect(one('h1')!.textContent).toBe('Characters');
    });

    it('offers there what was not saved', async () => {
      await openTam();
      await press('Edit');
      await type('textarea', 'Afraid');
      await comeBack(PHONE);
      await press('Characters');
      await press('Tam Reed');
      expect(one('.journal-notice')!.textContent).toContain('isn’t saved');

      await press('Edit');
      expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('Afraid');
    });

    it('shows the page that somebody else has made meanwhile', async () => {
      await openTam();
      await changeElsewhere(() => server.pages.set('tam', gmJournalPage('tam', { kind: 'CHARACTER', title: 'Tam Reed', character: tam })));

      expect(main().textContent).toContain('Text of tam');
    });

    it('goes back to the start if they leave the campaign', async () => {
      await openTam();
      await changeElsewhere(() => (server.characters = []));

      expect(view.way()).toEqual(JOURNAL_START);
    });
  });
});
