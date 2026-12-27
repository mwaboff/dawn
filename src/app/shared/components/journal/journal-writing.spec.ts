import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Subject, switchMap } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { GmJournalPage, JournalStatus } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';
import { UnsavedChanges } from '../../services/unsaved-changes.service';
import { installResizeObserverStub } from '../../testing/resize-observer.stub';
import { FakeJournalServer } from '../../testing/fake-journal-server';
import { gmJournalPage } from '../../testing/journal-samples';
import { drawn, stubDrawing } from '../../testing/picture-drawing';
import { JournalConnection, JournalLive } from './journal-live.service';
import { JOURNAL_START, JournalWay } from './journal-place';
import { JournalCovers, JournalView } from './journal-view/journal-view';
import { GameTable } from './table/game-table.service';

const PHONE = 390;
const LAPTOP = 1000;

@Component({
  imports: [JournalView],
  template: `
    <app-journal-view [campaignId]="7" [source]="{ role: 'gm' }" [outside]="outside()" [notes]="hasNotes() ? { content: notes, isEmpty: false } : undefined"
      [(way)]="way" (covers)="covers = $event" />
    <ng-template #notes>The GM's own notes</ng-template>
  `,
})
class Host {
  readonly outside = signal<string | null>(null);
  readonly hasNotes = signal(false);
  readonly way = signal<JournalWay>(JOURNAL_START);
  covers?: JournalCovers;
}

describe('Writing in the Journal', () => {
  const status = signal<JournalStatus | null>(null);
  const user = signal({ id: 3 });
  const connection = signal<JournalConnection>('live');
  let server: FakeJournalServer;
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;
  let view: Host;

  const one = <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector);
  /** The one with just this text, else the first that holds it. */
  const button = (text: string) => {
    const all = Array.from(document.querySelectorAll<HTMLElement>('button'));
    const nameOf = (element: HTMLElement) => (element.getAttribute('aria-label') ?? element.textContent!).trim();
    return all.find(element => nameOf(element) === text) ?? all.find(element => nameOf(element).includes(text));
  };
  const isWriting = () => one('app-journal-page-editor') !== null;
  const main = () => one('.main')!;

  async function press(text: string): Promise<void> {
    const found = button(text);
    if (!found) throw new Error(`Nothing to press: ${text}`);
    found.click();
    await fixture.whenStable();
  }

  async function confirm(): Promise<void> {
    one<HTMLElement>('.dialog-btn--confirm')!.click();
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
    user.set({ id: 3 });
    status.set(null);
    connection.set('live');
    server = new FakeJournalServer();
    server.pages.set('silas', gmJournalPage('silas', { title: 'Silas' }));
    server.pages.set('inn', gmJournalPage('inn', { title: 'The inn', kind: 'PLACE' }));
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user } },
        { provide: JournalService, useValue: server },
        GameTable,
        { provide: JournalLive, useValue: { typedLine: signal(null), status, revision: computed(() => status()?.revision ?? null), connection, pings: NEVER } },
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

  it.each([PHONE, LAPTOP])('makes a page of what was searched for, at %i px', async width => {
    await render(width);
    await type('input[type=search]', 'The bell');
    await vi.waitFor(() => expect(button('New page “The bell”')).toBeDefined());
    await press('New page “The bell”');
    await press('Quest');
    expect(one<HTMLInputElement>('label input')!.value).toBe('The bell');

    await press('Save');
    expect([...server.pages.values()].at(-1)).toMatchObject({ kind: 'QUEST', title: 'The bell' });
    if (width === PHONE) await press('Back to');
    else expect(one<HTMLInputElement>('input[type=search]')!.value).toBe('');
    expect(host.textContent).not.toContain('Nothing with');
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
      expect(one('nav .journal-notice')!.textContent).toContain('Your changes to “Silas” aren’t saved.');
      expect(main().textContent).toContain('Text of silas');
      await press('Continue');
      expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('Changed');
    });

    it('is offered beside the list wherever the GM goes', async () => {
      await render(LAPTOP);
      await press('New page');
      await press('Place');
      await type('label input', 'The mill');
      expect(one('.journal-notice')).toBeNull();
      await press('People');
      expect(isWriting()).toBe(false);
      expect(one('nav .journal-notice')!.textContent).toContain('Your new page “The mill” isn’t saved.');
      await press('Silas');
      expect(host.querySelectorAll('.journal-notice')).toHaveLength(1);

      await press('Continue');
      expect(one<HTMLInputElement>('label input')!.value).toBe('The mill');
      expect(one('.journal-notice')).toBeNull();
    });

    it('is folded into one line if there are several', async () => {
      await render(LAPTOP);
      for (const [title, next] of [['The mill', 'People'], ['The bell', 'Places']]) {
        await press('New page');
        await press('Place');
        await type('label input', title);
        await press(next);
      }
      expect(one('nav summary')!.textContent).toBe('2 unsaved pages');
      expect(Array.from(host.querySelectorAll('nav li p')).map(({ textContent }) => textContent)).toEqual([
        'Your new page “The mill” isn’t saved.', 'Your new page “The bell” isn’t saved.',
      ]);

      await press('Continue');
      expect(one<HTMLInputElement>('label input')!.value).toBe('The mill');
      expect(one('nav summary')).toBeNull();
      expect(one('nav .journal-notice')!.textContent).toContain('The bell');
    });

    it('is offered beside the list if a save fails after the GM went on', async () => {
      const answer = new Subject<never>();
      server.updatePage.mockReturnValueOnce(answer);
      await render(LAPTOP, 'silas');
      await press('Edit');
      await type('textarea', 'Changed');
      await press('Save');
      await press('Places');
      answer.error(new HttpErrorResponse({ status: 0 }));
      await fixture.whenStable();

      expect(one('nav .journal-notice')!.textContent).toContain('Your changes to “Silas” aren’t saved.');
    });

    it('is not taken up by "Edit" if the page is newer', async () => {
      await render(PHONE, 'silas');
      await press('Edit');
      await type('textarea', 'Old');
      await comeBack(PHONE);
      await changeElsewhere(() => server.changeElsewhere('silas', { parts: [{ id: 'x1', text: 'Newer', audience: { kind: 'ALL' } }] }));
      await press('People');
      await press('Silas');
      await press('Edit');
      expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('Newer');

      await press('Cancel');
      expect(one('.journal-notice')).not.toBeNull();
      await press('Continue');
      expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('Old');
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
      await confirm();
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

  it('goes on with the version from another device, and nothing brings the old text back', async () => {
    await render(PHONE, 'silas');
    await press('Edit');
    await type('textarea', 'Mine');
    server.changeElsewhere('silas', { parts: [{ id: 'part-of-silas', text: 'Theirs', audience: { kind: 'ALL' } }] });
    await press('Save');
    await press('Load the other version');
    await confirm();
    expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('Theirs');

    await type('textarea', 'Theirs, and this evening');
    await press('Save');
    expect(one('.journal-notice')).toBeNull();
    await press('Edit');
    expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('Theirs, and this evening');
  });

  it('stays where the GM went while the other version was loaded', async () => {
    await render(LAPTOP, 'silas');
    await press('Edit');
    await type('textarea', 'Mine');
    server.changeElsewhere('silas', { title: 'Old Silas' });
    await press('Save');
    const answer = new Subject<GmJournalPage>();
    server.getGmPage.mockReturnValueOnce(answer);
    await press('Load the other version');
    await confirm();
    await press('Places');
    answer.next(server.pages.get('silas')!);
    await fixture.whenStable();

    expect(isWriting()).toBe(false);
    expect(one('.main h1')!.textContent).toBe('Places');
  });

  it.each([PHONE, LAPTOP])('stays open for what is typed while the save runs, at %i px', async width => {
    const answer = new Subject<void>();
    const { createPage } = server;
    const create = createPage.getMockImplementation()!;
    createPage.mockImplementationOnce((id, request) => answer.pipe(switchMap(() => create(id, request))));
    await render(width);
    await press('New page');
    await press('Place');
    await type('label input', 'The mill');
    await press('Save');
    await type('textarea', 'It turns');
    answer.next();
    answer.complete();
    await fixture.whenStable();

    expect(one<HTMLTextAreaElement>('textarea')!.value).toBe('It turns');
    expect(view.way().at).toMatchObject({ kind: 'page' });
    expect(one('.who__words')!.textContent).toBe('GM only');
    await press('Save');
    expect([...server.pages.values()].at(-1)!.parts).toMatchObject([{ text: 'It turns' }]);
    expect(isWriting()).toBe(false);
  });

  it('does not take who sees the page beside the list for who sees a deleted one', async () => {
    server.changeElsewhere('inn', { audience: { kind: 'ALL' } });
    await render(LAPTOP, 'silas');
    await press('Edit');
    await type('textarea', 'Changed');
    await press('Add a part');
    await press('Places');
    await changeElsewhere(() => server.pages.delete('silas'));
    await press('The inn');
    await press('Continue');

    expect(isWriting()).toBe(true);
    expect(one('.who__words')).toBeNull();
  });

  it('sends nothing for somebody who has signed in since', async () => {
    await render(PHONE, 'silas');
    await press('Edit');
    await type('textarea', 'Changed');
    user.set({ id: 33 });
    await press('Save');

    expect(server.updatePage).not.toHaveBeenCalled();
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

    expect(one('p.journal-notice')!.textContent).toBe('This page was deleted.');
  });

  it('begins an empty Journal', async () => {
    server.pages.clear();
    await render(PHONE);
    await press('New page');
    await press('Place');

    expect(isWriting()).toBe(true);
  });

  describe('from the session notes, which opened by themselves', () => {
    let width: number;
    let observers: ReturnType<typeof installResizeObserverStub>;

    beforeEach(async () => {
      observers = installResizeObserverStub();
      await render(LAPTOP);
      width = LAPTOP;
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
      view.hasNotes.set(true);
      await fixture.whenStable();
      expect(main().textContent).toContain('own notes');
    });

    afterEach(() => observers.restore());

    async function writeNew(): Promise<void> {
      await press('New page');
      await press('Place');
      await type('label input', 'The mill');
    }

    async function resize(to: number): Promise<void> {
      width = to;
      observers.triggerAll();
      await fixture.whenStable();
    }

    it('leads back to them, also if a session has begun', async () => {
      await changeElsewhere(() => server.pages.set('tonight', gmJournalPage('tonight', { kind: 'SESSION', session: { number: 1, running: true } })));
      await writeNew();
      await press('Cancel');
      await confirm();

      expect(main().textContent).toContain('own notes');
    });

    it('stays open when the list has to make way, and leads back to them then too', async () => {
      await writeNew();
      await resize(PHONE);
      expect(one<HTMLInputElement>('label input')!.value).toBe('The mill');

      await press('Cancel');
      await confirm();
      expect(main().textContent).toContain('own notes');
    });
  });

  it.each<[string, () => void]>([
    ['an ended campaign', () => (server.isEnded = true)],
    ['a Journal that is a page of its own', () => view.outside.set('Campaign')],
  ])('offers nothing to write in %s', async (_, change) => {
    server.isEnded = false;
    await render(LAPTOP, 'silas');
    expect(button('Edit')).toBeDefined();
    await changeElsewhere(change);
    await type('input[type=search]', 'The bell');
    await vi.waitFor(() => expect(host.textContent).toContain('Nothing with'));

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

  it.each(['Sessions', 'Characters'])('has no "New" in %s', async section => {
    server.characters = [{ sheetId: 12, name: 'Tam Reed', level: 3 }];
    server.pages.set('s5', gmJournalPage('s5', { kind: 'SESSION', title: 'The flood' }));
    await render(PHONE);
    await press(section);

    expect(one('h1')!.textContent).toBe(section);
    expect(one('app-journal-section-view header button')).toBeNull();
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

    it('is back in the list without a page once that was deleted', async () => {
      server.pages.set('tam', gmJournalPage('tam', { kind: 'CHARACTER', title: 'Tam Reed', character: tam }));
      await openTam();
      await press('Edit');
      await press('Delete this page');
      await confirm();
      expect(server.pages.has('tam')).toBe(false);

      await press('Tam Reed');
      expect(view.way().at).toMatchObject({ kind: 'character', sheetId: 12 });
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

  describe('a picture', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    async function choose(): Promise<void> {
      const event = Object.assign(new Event('drop', { cancelable: true, bubbles: true }), { dataTransfer: { files: [new File(['a'], 'a.jpg')] } });
      document.body.dispatchEvent(event);
      await drawn();
      await fixture.whenStable();
    }

    it('becomes a page of its own', async () => {
      stubDrawing();
      await render(PHONE);
      await press('New page');
      await press('Picture');
      await choose();
      const field = document.querySelector<HTMLInputElement>('.popover .form-input')!;
      field.value = 'The harbor';
      field.dispatchEvent(new Event('input'));
      await press('Add');

      expect(isWriting()).toBe(false);
      expect(one('h1')!.textContent).toBe('The harbor');
      expect([...server.pages.values()].at(-1)).toMatchObject({ kind: 'PICTURE', picture: { id: server.pictures[0].id }, parts: [] });
    });

    it('becomes a map just as quickly', async () => {
      await choosePage('The harbor', 'Map');
      expect(document.querySelector('.popover__title')!.textContent).toBe('New map');
      await press('Add');

      expect([...server.pages.values()].at(-1)).toMatchObject({ kind: 'MAP', title: 'The harbor', picture: { id: server.pictures[0].id }, parts: [] });
    });

    /** To where only "Add" is missing. */
    async function choosePage(title: string, kind = 'Picture'): Promise<void> {
      stubDrawing();
      await render(PHONE);
      await press('New page');
      await press(kind);
      await choose();
      const field = document.querySelector<HTMLInputElement>('.popover .form-input')!;
      field.value = title;
      field.dispatchEvent(new Event('input'));
    }

    it('needs a title before it leaves the window', async () => {
      await choosePage('');
      await press('Add');

      expect(isWriting()).toBe(false);
      expect(document.querySelector('.popover')!.textContent).toContain('The page needs a title.');
    });

    it('stays in the window until the page is there', async () => {
      await choosePage('The harbor');
      server.next.push('silent');
      await press('Add');

      expect(isWriting()).toBe(false);
      expect(button('Adding')).toBeDefined();
      expect(one('app-journal-unsaved-drafts')!.textContent!.trim()).toBe('');
    });

    it('goes on in the editor, without boxes for text, when the page can\'t be saved', async () => {
      await choosePage('The harbor');
      server.next.push(500);
      await press('Add');

      expect(document.querySelector('.popover')).toBeNull();
      expect(isWriting()).toBe(true);
      expect(one('app-journal-page-editor')!.textContent).toContain('Couldn’t save this page');
      await press('Cancel');
      expect(one('.dialog-title')!.textContent).toContain('Discard your changes?');
      expect(one('textarea')).toBeNull();
      expect(button('Add a part')).toBeUndefined();
    });

    it('is saved with who the GM saw reading the page, and not when that is no longer true', async () => {
      stubDrawing();
      await render(PHONE, 'silas');
      const { readers } = server.pages.get('silas')!;
      await press('Edit');
      await press('Add a picture');
      await choose();
      server.next.push(new HttpErrorResponse({ status: 409, error: { error: 'Readers Changed' } }));
      await press('Save');

      const [, , request] = server.updatePage.mock.lastCall!;
      expect(request).toMatchObject({ pictureId: server.pictures[0].id, readers });
      expect(server.pages.get('silas')!.picture).toBeUndefined();
      expect(isWriting()).toBe(true);
      expect(server.updatePage).toHaveBeenCalledOnce();
    });

    it('can be left out if it has gone, but not with Enter held down', async () => {
      stubDrawing();
      await render(PHONE, 'silas');
      await press('Edit');
      await press('Add a picture');
      await choose();
      server.pictures = [];
      await press('Save');
      const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
      button('Save without it')!.dispatchEvent(held);
      expect(held.defaultPrevented).toBe(true);

      await press('Save without it');
      expect(isWriting()).toBe(false);
      expect(server.updatePage.mock.lastCall![2].pictureId).toBeNull();
    });

    it('goes into the text where the caret was', async () => {
      stubDrawing();
      await render(PHONE, 'silas');
      await press('Edit');
      const box = one<HTMLTextAreaElement>('textarea')!;
      box.focus();
      box.setSelectionRange(2, 2);
      const before = box.value;
      await fixture.whenStable();
      await press('Picture');
      await choose();
      await press('Add');

      expect(box.value.startsWith(`${before}\n\n![](picture:${server.pictures[0].id})`)).toBe(true);
      expect(document.activeElement).toBe(box);
    });
  });
});
