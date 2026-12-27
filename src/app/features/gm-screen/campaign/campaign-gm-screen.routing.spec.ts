import { Location } from '@angular/common';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { appConfig } from '../../../app.config';
import { AuthService } from '../../../core/services/auth.service';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { clickOnce } from '../../../shared/testing/clicks';
import { GM, gmJournalPage, journalEntry, journalIndex } from '../../../shared/testing/journal-samples';
import { LAPTOP, PHONE, button } from '../../../shared/testing/journal-screen';
import { installResizeObserverStub } from '../../../shared/testing/resize-observer.stub';

const NOTES = /campaigns\/(\d+)\/gm-notes$/;
const FEAR = /campaigns\/(\d+)\/fear$/;

/** Every campaign has its own name, Fear and notes. */
function campaign(id: number, overrides: Partial<CampaignResponse> = {}): CampaignResponse {
  return {
    id, name: `Campaign ${id}`, creatorId: 1, gameMasterIds: [1], playerIds: [], pendingCharacterSheetIds: [],
    playerCharacterIds: [42], playerCharacters: [{ id: 42, name: 'Brenna', level: 1, ownerId: 2, createdAt: '', lastModifiedAt: '' }],
    nonPlayerCharacterIds: [], nonPlayerCharacters: [],
    fear: id, gmNotes: `notes ${id}`, gmNotesVersion: 1, isEnded: false, createdAt: '', lastModifiedAt: '',
    ...overrides,
  };
}

/** The page under the app's own routes and router settings, which is where switching happens. */
describe('CampaignGmScreen, going from one campaign to another', () => {
  let harness: RouterTestingHarness;
  let httpMock: HttpTestingController;
  let router: Router;
  let observers: ReturnType<typeof installResizeObserverStub>;
  let width: number;
  let hasSession: boolean;

  // The page loads it when its tab opens. Here that must not depend on how busy the machine is.
  beforeAll(() => import('../../../shared/components/journal/journal-view/journal-view'));

  beforeEach(async () => {
    localStorage.clear();
    // Room for the Journal's list, so that the notes are open beside it.
    width = LAPTOP;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    observers = installResizeObserverStub();
    hasSession = false;
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
    const auth = TestBed.inject(AuthService);
    vi.spyOn(auth, 'checkSession').mockReturnValue(of(null));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (auth as any)['currentUser'].set({ id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    harness.fixture.destroy();
    observers.restore();
    localStorage.clear();
  });

  /** Lets navigations and renders finish, and answers everything that only loads. */
  async function settle(): Promise<void> {
    for (let turn = 0; turn < 8; turn++) {
      await new Promise(resolve => setTimeout(resolve));
      harness.detectChanges();
      httpMock.match(r => /countdowns|encounter/.test(r.url)).filter(r => !r.cancelled)
        .forEach(r => r.flush(r.request.url.endsWith('/encounters') ? { content: [] } : []));
      answerCampaigns();
      answerJournal();
    }
  }

  function answerJournal(): void {
    const tonight = { title: 'Session 6', kind: 'SESSION', session: { number: 6, running: true } } as const;
    const pages = [
      journalEntry('silas', { title: 'Silas' }), journalEntry('harbor', { title: 'The harbor', kind: 'MAP' }), ...(hasSession ? [journalEntry('s6', tonight)] : []),
    ];
    const answer = (url: RegExp, body: object) =>
      httpMock.match(r => url.test(r.url)).filter(r => !r.cancelled).forEach(r => r.flush(body));
    answer(/journal\/status$/, { role: 'GM', revision: 'r1', hasNews: false });
    answer(/journal\/gm$/, {
      ...journalIndex([]), isEnded: false, npcs: [], nextSessionNumber: 1, players: [{ userId: 2, name: 'nora', characterNames: ['Brenna'] }],
      pages: pages.map(page => ({ ...page, audience: GM })),
    });
    answer(/journal\/gm\/pages\/silas$/, gmJournalPage('silas', { title: 'Silas' }));
    answer(/journal\/gm\/pages\/s6$/, gmJournalPage('s6', { ...tonight, parts: [], lines: [], shown: [] }));
    answer(/journal\/gm\/pages\/harbor$/, gmJournalPage('harbor', { title: 'The harbor', kind: 'MAP', parts: [], picture: { id: 'pic', title: '', width: 400, height: 400 } }));
  }

  function answerCampaigns(): void {
    httpMock.match(r => /campaigns\/\d+$/.test(r.url)).filter(r => !r.cancelled)
      .forEach(r => r.flush(campaign(Number(r.request.url.split('/').pop()))));
  }

  async function go(id: number): Promise<void> {
    await router.navigateByUrl(`/campaign/${id}/gm-screen`);
    await settle();
    // As often as a busy machine needs.
    for (let round = 0; !notes() && round < 20; round++) await settle();
  }

  const find = <T extends Element>(selector: string) => harness.fixture.nativeElement.querySelector(selector) as T;
  const notes = () => find<HTMLTextAreaElement>('#gm-notes-textarea');
  const address = () => TestBed.inject(Location).path();
  const sent = (url: RegExp): TestRequest => httpMock.expectOne(r => url.test(r.url));
  const shown = () => ({
    name: find('h1').textContent, fear: find('.fear__value').textContent, notes: notes().value,
  });

  function type(text: string): void {
    notes().value = text;
    notes().dispatchEvent(new Event('input'));
  }

  function failCopies(): void {
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key.startsWith('gm-notes:')) throw new Error('full');
      setItem.call(this, key, value);
    });
  }

  async function click(label: string): Promise<void> {
    const buttons = [...harness.fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    clickOnce(buttons.find(button => (button.ariaLabel ?? button.textContent!.trim()).startsWith(label))!);
    await settle();
  }

  it('shows the campaign in the address, also with Back and Forward', async () => {
    await go(1);
    expect(shown()).toEqual({ name: 'Campaign 1', fear: '1', notes: 'notes 1' });
    await go(2);
    expect(shown()).toEqual({ name: 'Campaign 2', fear: '2', notes: 'notes 2' });

    TestBed.inject(Location).back();
    await settle();
    expect(shown().name).toBe('Campaign 1');
    TestBed.inject(Location).forward();
    await settle();
    expect(shown().name).toBe('Campaign 2');
  });

  it('shows the last of several campaigns chosen quickly', async () => {
    await go(1);
    const quick = [2, 3, 2, 3].map(id => router.navigateByUrl(`/campaign/${id}/gm-screen`));
    await settle();
    await Promise.all(quick);

    expect(address()).toBe('/campaign/3/gm-screen');
    expect(shown()).toEqual({ name: 'Campaign 3', fear: '3', notes: 'notes 3' });
  });

  it('stops checking the campaign that was left', async () => {
    await go(1);
    await go(2);
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));

    const checks = httpMock.match(r => /campaigns\/\d+$/.test(r.url));
    expect(checks.map(({ request }) => request.url.split('/').pop())).toEqual(['2']);
  });

  it('asks for news of the Journal of the campaign on screen, until the page is left', async () => {
    const asked = () => {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      return httpMock.match(r => r.url.endsWith('/journal/status')).map(({ request }) => /campaigns\/(\d+)/.exec(request.url)![1]);
    };

    await go(1);
    expect(asked()).toEqual(['1']);
    await go(2);
    expect(asked()).toEqual(['2']);
    await router.navigateByUrl('/campaign/2');
    await settle();
    expect(find('app-campaign')).not.toBeNull();
    expect(asked()).toEqual([]);
  });

  it('saves notes and Fear to the campaign they were changed in, and shows them only there', async () => {
    await go(1);
    type('typed in 1');
    find<HTMLButtonElement>('[aria-label="Gain a Fear"]').click();
    const fear = sent(FEAR);
    await go(2);
    expect(shown()).toEqual({ name: 'Campaign 2', fear: '2', notes: 'notes 2' });

    expect(fear.request.url).toContain('/campaigns/1/');
    fear.flush(campaign(1, { fear: 2 }));
    const saved = sent(NOTES);
    expect(saved.request.url).toContain('/campaigns/1/');
    expect(saved.request.body.gmNotes).toBe('typed in 1');
    saved.flush(campaign(1, { gmNotes: 'typed in 1', gmNotesVersion: 2 }));
    await settle();
    expect(shown()).toEqual({ name: 'Campaign 2', fear: '2', notes: 'notes 2' });
    httpMock.expectNone(r => /campaigns\/2\//.test(r.url));
  });

  it('opens on the Journal where a link asks for it, once', async () => {
    localStorage.setItem('oh-sheet:gm-tabs-last', '["fight"]');
    await router.navigateByUrl('/campaign/1/gm-screen?tab=journal');
    await settle();

    expect(find('[role="tab"][aria-selected="true"]').textContent).toBe('Journal');
    expect(address()).toBe('/campaign/1/gm-screen');
  });

  it('keeps what was typed in the notes while the GM looks at a page and at another tab', async () => {
    await go(1);
    type('typed in 1');
    await click('People');
    await click('Silas');
    expect(notes()).toBeNull();
    await click('Rules');
    await click('Journal');
    await click('Session notes');

    expect(notes().value).toBe('typed in 1');
    await vi.waitFor(() => expect(sent(NOTES).request.body.gmNotes).toBe('typed in 1'), { timeout: 2000 });
  });

  describe('with the browser\'s Back', () => {
    const selected = () => find('[role="tab"][aria-selected="true"]').textContent;
    const title = () => find('.main h1')?.textContent;

    async function browser(steps: number): Promise<void> {
      TestBed.inject(Location).historyGo(steps);
      await settle();
    }

    beforeEach(async () => {
      await router.navigateByUrl('/campaign/1');
      await settle();
      await go(1);
    });

    it('goes through the Journal before it leaves the GM screen, and Forward leads there again', async () => {
      await click('People');
      await click('Silas');
      expect(title()).toBe('Silas');
      expect(address()).toBe('/campaign/1/gm-screen');

      await browser(-1);
      expect(title()).toBe('People');
      await browser(-1);
      expect(notes()).not.toBeNull();
      await browser(-1);
      expect(address()).toBe('/campaign/1');
      await browser(3);
      expect(title()).toBe('Silas');
    });

    it('finds the place and the tab again on the way back from another page', async () => {
      await click('People');
      await click('Fight');
      await router.navigateByUrl('/campaign/2');
      await settle();
      // By now another browser tab was on this one.
      localStorage.setItem('oh-sheet:gm-tabs-last', '["rules"]');

      await browser(-1);
      expect(selected()).toBe('Fight');
      await click('Journal');
      expect(title()).toBe('People');
    });

    it('leaves the GM screen from another tab at once if the Journal was not used', async () => {
      await click('Rules');
      await click('Fight');

      await browser(-1);
      expect(address()).toBe('/campaign/1');
    });

    describe.each([['the notes', 'Session notes', false], ['tonight’s session', 'Tonight', true]])('leads to the list from %s, which stood beside it', (_, name, isRunning) => {
      const isKept = () => (isRunning ? title() === 'Session 6' : notes() !== null);

      async function resize(to: number): Promise<void> {
        width = to;
        observers.instances.filter(({ observed }) => observed.has(find('app-journal-view'))).forEach(observer => observer.fire());
        await settle();
        expect(isKept()).toBe(true);
      }

      beforeEach(async () => {
        await router.navigateByUrl('/campaign/1');
        hasSession = isRunning;
        await router.navigateByUrl('/campaign/1/gm-screen');
        await settle();
        expect(isKept()).toBe(true);
      });

      it('once the Journal is narrower, and Forward leads there again', async () => {
        await resize(PHONE);
        expect(find('app-journal-list')).toBeNull();
        await browser(-1);
        expect([address(), isKept()]).toEqual(['/campaign/1/gm-screen', false]);
        expect(find('app-journal-list')).not.toBeNull();

        await browser(1);
        expect(isKept()).toBe(true);
      });

      it('without a step for a click on it while it stands there', async () => {
        await click(name);
        expect(isKept()).toBe(true);
        await browser(-1);
        expect(address()).toBe('/campaign/1');

        await browser(1);
        expect(isKept()).toBe(true);
        await browser(-1);
        expect(address()).toBe('/campaign/1');
      });

      it('also if it was clicked before', async () => {
        await click(name);
        await resize(PHONE);
        await browser(-1);
        expect(address()).toBe('/campaign/1/gm-screen');
        expect(find('app-journal-list')).not.toBeNull();
        await browser(-1);
        expect(address()).toBe('/campaign/1');
      });

      it('with one step, however often the width has changed', async () => {
        for (const to of [PHONE, LAPTOP, PHONE, LAPTOP, PHONE]) await resize(to);
        await browser(-1);
        expect(find('app-journal-list')).not.toBeNull();
        await browser(-1);
        expect(address()).toBe('/campaign/1');
      });
    });

    it('closes a window first, also where only the way out is left', async () => {
      await click('Dice');
      expect(find('#dice-roller-menu.is-open, #dice-roller-menu')).not.toBeNull();
      await browser(-1);
      expect(address()).toBe('/campaign/1/gm-screen');
      expect(find('[aria-controls="dice-roller-menu"]').ariaExpanded).toBe('false');

      await click('People');
      await click('Dice');
      await browser(-1);
      expect(title()).toBe('People');
      await browser(-1);
      expect(title()).toBeUndefined();
      await browser(-1);
      expect(address()).toBe('/campaign/1');
    });

    it.each([
      ['a popover', [], 'More', '.popover'],
      ['a character over the tabs', [], 'Brenna', 'app-party-character'],
      ['a new order of the tabs', [], 'Reorder tabs', '.tabs__finish'],
      ['the choice of a place for a pin', ['Maps', 'The harbor'], 'Add a pin', '[aria-label="Set the pin here"]'],
    ])('closes %s, and nothing else', async (_, way, opener, open) => {
      for (const label of way) await click(label);
      const before = title();
      await click(opener);
      expect(document.querySelector(open)).not.toBeNull();

      await browser(-1);
      expect(document.querySelector(open)).toBeNull();
      expect(address()).toBe('/campaign/1/gm-screen');
      expect(title()).toBe(before);
    });

    it('leaves the editor alone behind another tab, whatever was typed', async () => {
      await click('People');
      await click('Silas');
      await click('Edit');
      const text = find<HTMLInputElement>('app-journal-page-editor input[type="text"]');
      text.value = 'Silas Vane';
      text.dispatchEvent(new Event('input'));
      await click('Rules');

      await browser(-1);
      expect(find('app-confirm-dialog')).toBeNull();
      expect(title()).toBe('People');
    });

    it('does not stop at “See as” behind another tab', async () => {
      await click('More');
      clickOnce(button('Brenna', document.querySelector('.popover')!));
      await settle();
      expect(find('app-journal-see-as-bar')).not.toBeNull();
      await click('Rules');

      await browser(-1);
      expect(address()).toBe('/campaign/1');
    });

    it('asks before it drops what was written, and goes on writing with a second Back', async () => {
      await click('People');
      await click('Silas');
      await click('Edit');
      const text = () => find<HTMLInputElement>('app-journal-page-editor input[type="text"]');
      text().value = 'Silas Vane';
      text().dispatchEvent(new Event('input'));

      await browser(-1);
      expect(find('app-confirm-dialog')).not.toBeNull();
      await browser(-1);
      expect(find('app-confirm-dialog')).toBeNull();
      expect(text().value).toBe('Silas Vane');
      await browser(-1);
      await click('Discard');
      expect(title()).toBe('Silas');
    });
  });

  describe('with notes that would be lost', () => {
    let moving: Promise<boolean>;

    beforeEach(async () => {
      failCopies();
      await go(1);
      type('typed in 1');
      moving = router.navigateByUrl('/campaign/2/gm-screen');
      await settle();
    });

    const answerNotes = () => httpMock.match(r => NOTES.test(r.url)).forEach(r => r.flush(campaign(1, { gmNotesVersion: 2 })));

    it('asks first, and stays on the campaign and its address', async () => {
      expect(find('app-confirm-dialog')).toBeTruthy();
      await click('Stay');

      expect(await moving).toBe(false);
      expect(address()).toBe('/campaign/1/gm-screen');
      expect(shown()).toEqual({ name: 'Campaign 1', fear: '1', notes: 'typed in 1' });
      answerNotes();
    });

    it('goes on after "Leave"', async () => {
      await click('Leave');

      expect(await moving).toBe(true);
      expect(shown()).toEqual({ name: 'Campaign 2', fear: '2', notes: 'notes 2' });
      expect(find('app-confirm-dialog')).toBeNull();
      answerNotes();
    });
  });

  it('says so when the address has no usable id', async () => {
    await router.navigateByUrl('/campaign/nothing/gm-screen');
    await settle();

    expect(find('.error__title').textContent).toBe('Campaign Not Found');
  });
});
