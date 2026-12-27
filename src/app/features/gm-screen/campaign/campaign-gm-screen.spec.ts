import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { CampaignGmScreen } from './campaign-gm-screen';
import { CampaignResponse } from '../../../shared/models/campaign-api.model';
import { FIGHT_FEAR } from '../../../shared/components/encounter-run/fight-fear';
import { Fights } from '../../../shared/components/encounter-run/fights';
import { AuthService } from '../../../core/services/auth.service';
import { UnsavedChanges } from '../../../shared/services/unsaved-changes.service';
import { GmNotes } from './gm-notes.service';
import { GmScreenContext } from './gm-screen-context.service';

function buildCampaign(overrides: Partial<CampaignResponse> = {}): CampaignResponse {
  return {
    id: 1,
    name: 'Test Campaign',
    description: 'A test',
    creatorId: 1,
    gameMasterIds: [1],
    playerIds: [2],
    pendingCharacterSheetIds: [],
    playerCharacterIds: [],
    nonPlayerCharacterIds: [],
    fear: 3,
    isEnded: false,
    createdAt: '2026-01-01T00:00:00',
    lastModifiedAt: '2026-01-01T00:00:00',
    ...overrides,
  };
}

describe('CampaignGmScreen', () => {
  let fixture: ComponentFixture<CampaignGmScreen>;
  let component: CampaignGmScreen;
  let el: HTMLElement;
  let httpTesting: HttpTestingController;

  // The page loads it when its tab opens. Here that must not depend on how busy the machine is.
  beforeAll(() => import('../../../shared/components/journal/journal-view/journal-view'));

  function setup(): void {
    TestBed.configureTestingModule({
      imports: [CampaignGmScreen],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });

    fixture = createScreen();
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    httpTesting = TestBed.inject(HttpTestingController);
  }

  function createScreen(): ComponentFixture<CampaignGmScreen> {
    const screen = TestBed.createComponent(CampaignGmScreen);
    screen.componentRef.setInput('id', 1);
    return screen;
  }

  /** The box for them is in the Journal, which loads later. */
  const notes = () => fixture.componentRef.injector.get(GmNotes);

  afterEach(() => {
    // Or a test that makes the window a phone's leaves it that way for the next one.
    vi.restoreAllMocks();
    // Once the campaign resolves, the Countdowns and Encounters panels load their own lists, and the
    // page checks the campaign once more.
    // That belongs to each panel's own spec, not the shell's, so drain it here rather than
    // asserting on it in every test. Already-cancelled ones are the panel being torn down
    // mid-flight, which cannot be flushed.
    httpTesting
      .match(r => /\/countdowns|\/encounters|\/encounter-runs/.test(r.url))
      .filter(request => !request.cancelled)
      .forEach(request => request.flush([]));
    httpTesting.match(r => r.url.endsWith('/campaigns/1')).forEach(request => request.flush(buildCampaign()));
    httpTesting.match(r => r.url.includes('/journal')).filter(request => !request.cancelled)
      .forEach(request => request.flush('no', { status: 404, statusText: 'Not Found' }));
    httpTesting.verify();
  });

  it('should create', () => {
    setup();
    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());

    expect(component).toBeTruthy();
  });

  it('shows the bar, the party and the Journal to a game master', async () => {
    setup();
    const authService = TestBed.inject(AuthService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (authService as any)['currentUser'].set({ id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });

    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
    fixture.detectChanges();
    await vi.waitFor(() => expect(el.querySelector('app-journal-view')).toBeTruthy());

    expect(el.querySelector('h1')?.textContent).toBe('Test Campaign');
    expect(el.querySelector('.fear__value')?.textContent).toBe('3');
    expect(el.querySelector('aside h2')?.textContent).toBe('Party');
    expect(el.querySelector('app-pinned-rules')).toBeTruthy();
  });

  it('lets a fight spend the Fear of its own bar', () => {
    setup();
    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());

    const { injector } = fixture.debugElement;
    expect(injector.get(FIGHT_FEAR)).toBe(injector.get(GmScreenContext));
  });

  it('looks up rules from the top row and from the pinned topics', () => {
    setup();
    const authService = TestBed.inject(AuthService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (authService as any)['currentUser'].set({ id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
    fixture.detectChanges();
    const press = (host: string, label: string) => {
      Array.from(el.querySelectorAll<HTMLElement>(`${host} button`)).find(button => button.textContent!.includes(label))!.click();
      fixture.detectChanges();
    };

    press('app-table-top', 'Look up a rule');
    expect(el.querySelector('#stage-tab-rules')!.ariaSelected).toBe('true');
    // The dice tray moves off the search and the list.
    expect(el.querySelector('app-table-top')!.classList).toContain('is-on-rules');
    press('app-pinned-rules', 'Short Rest & Long Rest');
    expect(el.querySelector('app-rules-topic h2')?.textContent).toBe('Short Rest & Long Rest');
  });

  it('closes an untouched countdown window when "/" looks up a rule', () => {
    setup();
    document.body.append(el);
    const authService = TestBed.inject(AuthService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (authService as any)['currentUser'].set({ id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
    fixture.detectChanges();
    Array.from(el.querySelectorAll<HTMLElement>('app-countdown-bar button')).find(button => button.textContent!.includes('+ Add'))!.click();
    fixture.detectChanges();
    expect(el.querySelector('app-popover')).toBeTruthy();

    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(el.querySelector('app-popover')).toBeNull();
    el.remove();
  });

  it.each([
    ['the window of a countdown', 'app-countdown-bar', '+ Add', 'app-popover'],
    ['the dice', 'app-table-top', 'Dice', '#dice-roller-menu'],
  ])('closes only the rules on Escape, and not %s', (_, host, label, window) => {
    setup();
    document.body.append(el);
    const authService = TestBed.inject(AuthService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (authService as any)['currentUser'].set({ id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
    fixture.detectChanges();
    const press = (key: string) => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    const tab = () => el.querySelector('[role="tab"][aria-selected="true"]')?.id;
    Array.from(el.querySelectorAll<HTMLElement>(`${host} button`)).find(button => button.textContent!.includes(label))!.click();
    fixture.detectChanges();
    // A window with something typed in it stays when the rules are looked up.
    const name = el.ownerDocument.querySelector<HTMLInputElement>('.popover #cd-name');
    if (name) {
      name.value = 'Fog';
      name.dispatchEvent(new Event('input'));
      name.blur();
    }
    press('/');
    expect(tab()).toBe('stage-tab-rules');

    press('Escape');
    expect(tab()).toBe('stage-tab-journal');
    expect(el.querySelector(window)).toBeTruthy();
    press('Escape');
    expect(el.querySelector(window)).toBeNull();
    el.remove();
  });

  it('opens a character over the stage, and closes it when the same name is pressed again', () => {
    setup();
    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign({ creatorId: 1 }));
    const origin = document.createElement('button');

    component.onCharacterPressed({ id: 42, origin });
    expect(component.openCharacter()?.id).toBe(42);
    component.onCharacterPressed({ id: 43, origin });
    expect(component.openCharacter()?.id).toBe(43);
    component.onCharacterPressed({ id: 43, origin });
    expect(component.openCharacter()).toBeNull();
  });

  describe('a character opened from the party', () => {
    const brenna = { id: 42, name: 'Brenna', level: 3, ownerId: 2, createdAt: '', lastModifiedAt: '' };
    const stage = () => el.querySelector('app-table-stage')!;
    const characterWindow = () => el.querySelector('app-party-character');
    const escape = () => new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    const answerCampaign = () => httpTesting.expectOne(r => r.url.endsWith('/campaigns/1'))
      .flush(buildCampaign({ playerCharacters: [brenna] }));

    /** Opens the page and presses Brenna's name. */
    function pressName(): HTMLButtonElement {
      setup();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (TestBed.inject(AuthService) as any)['currentUser'].set({ id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
      document.body.append(el);
      fixture.detectChanges();
      answerCampaign();
      // The first check. A save waits for its answer.
      answerCampaign();
      fixture.detectChanges();

      const name = el.querySelector<HTMLButtonElement>('aside .card__name')!;
      name.click();
      fixture.detectChanges();
      return name;
    }

    afterEach(() => {
      vi.restoreAllMocks();
      httpTesting.match(r => r.url.includes('/character-sheets/'));
      el.remove();
      localStorage.clear();
    });

    it.each([
      ['"Close"', () => el.querySelector<HTMLButtonElement>('.character__close')!.click()],
      ['Escape', () => document.body.dispatchEvent(escape())],
    ])('lies over an inert stage until %s closes it', (_, close) => {
      const name = pressName();
      expect(characterWindow()).toBeTruthy();
      expect(stage().hasAttribute('inert')).toBe(true);

      close();
      fixture.detectChanges();

      expect(characterWindow()).toBeNull();
      expect(stage().hasAttribute('inert')).toBe(false);
      expect(document.activeElement).toBe(name);
    });

    it.each([
      ['a pinned rule', () => el.querySelector<HTMLButtonElement>('app-pinned-rules button')!.click()],
      ['"Look up a rule"', () => el.querySelector<HTMLButtonElement>('[aria-keyshortcuts="/"]')!.click()],
      ['"/"', () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }))],
    ])('makes way for the rules on %s, and leaves the focus to come back to the name', (_, ask) => {
      const name = pressName();
      el.querySelector<HTMLButtonElement>('.character__close')!.focus();
      const focus = vi.spyOn(name, 'focus');

      ask();
      fixture.detectChanges();

      expect(characterWindow()).toBeNull();
      expect(stage().hasAttribute('inert')).toBe(false);
      expect(el.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toContain('Rules');
      expect(focus).toHaveBeenCalledOnce();
    });

    it('makes way for the rules on "/" also where it covers the screen', () => {
      // In one column the window is modal, and "/" waits for any other modal window.
      vi.spyOn(BreakpointObserver.prototype, 'observe').mockReturnValue(of({ matches: true, breakpoints: {} }));
      vi.spyOn(BreakpointObserver.prototype, 'isMatched').mockReturnValue(true);
      pressName();
      expect(characterWindow()!.querySelector('[role="dialog"]')!.getAttribute('aria-modal')).toBe('true');

      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
      fixture.detectChanges();

      expect(characterWindow()).toBeNull();
      expect(el.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toContain('Rules');
    });

    it('gives the focus to "Party" when the character has left the campaign', () => {
      pressName();
      fixture.debugElement.injector.get(GmScreenContext).setCampaign(buildCampaign());
      fixture.detectChanges();

      document.body.dispatchEvent(escape());
      fixture.detectChanges();

      expect(document.activeElement).toBe(el.querySelector('#party-title'));
    });

    it('stays open when Escape answers "Leave without saving?"', async () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
      pressName();
      notes().type('typed');
      const answer = component.canLeave();
      fixture.detectChanges();

      el.querySelector('app-confirm-dialog button')!.dispatchEvent(escape());
      fixture.detectChanges();

      expect(await answer).toBe(false);
      expect(characterWindow()).toBeTruthy();
      fixture.destroy();
      httpTesting.match(r => r.url.includes('/gm-notes')).forEach(request => request.flush(buildCampaign()));
    });
  });

  it('should offer the dice roller to a game master but not on an access-denied screen', () => {
    setup();
    const authService = TestBed.inject(AuthService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (authService as any)['currentUser'].set({ id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });

    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
    fixture.detectChanges();
    expect(el.querySelector('app-dice-roller')).toBeTruthy();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (authService as any)['currentUser'].set({ id: 99, username: 'player', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
    fixture.detectChanges();
    expect(el.querySelector('app-dice-roller')).toBeNull();
  });

  it('should show access-denied for a non-game-master, non-admin user', () => {
    setup();
    const authService = TestBed.inject(AuthService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (authService as any)['currentUser'].set({ id: 2, username: 'player1', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });

    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
    fixture.detectChanges();

    expect(el.querySelector('.error__title')?.textContent?.trim()).toBe('Access Denied');
    expect(el.querySelector('app-table-top')).toBeFalsy();
  });

  it('should show the screen for an admin even when not in gameMasterIds', () => {
    setup();
    const authService = TestBed.inject(AuthService);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (authService as any)['currentUser'].set({ id: 2, username: 'admin_user', email: '', role: 'ADMIN', createdAt: '', lastModifiedAt: '' });

    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
    fixture.detectChanges();

    expect(el.querySelector('app-table-top')).toBeTruthy();
  });

  it('has one thing at a time on a phone, under the name and Fear, and no menu', () => {
    vi.spyOn(BreakpointObserver.prototype, 'observe').mockReturnValue(of({ matches: true, breakpoints: {} }));
    setup();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (TestBed.inject(AuthService) as any)['currentUser'].set({ id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
    fixture.detectChanges();
    const open = (tab: string) => {
      el.querySelector<HTMLButtonElement>(`#stage-tab-${tab}`)!.click();
      fixture.detectChanges();
    };
    const isOut = (selector: string) => !!el.querySelector(selector)!.closest('[inert]');
    const parts = () => ['aside', 'app-countdown-bar', 'app-fear-counter-panel'].map(isOut);

    expect(el.querySelector('.table')!.classList).toContain('page-bare');
    expect(el.querySelector('a[aria-label="Back to campaign"]')).toBeTruthy();
    expect(el.querySelector('.top__reorder')).toBeTruthy();
    // The party, the countdowns and Fear: true where it is out of reach.
    expect(parts()).toEqual([false, true, false]);
    open('countdowns');
    expect(parts()).toEqual([true, false, false]);
    // The rules take the whole screen.
    open('rules');
    expect(parts()).toEqual([true, true, true]);
  });

  describe('in a window smaller than a desktop', () => {
    function show(phone: boolean): void {
      vi.spyOn(BreakpointObserver.prototype, 'observe').mockImplementation(query =>
        of({ matches: phone || !String(query).includes('699'), breakpoints: {} }));
      setup();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (TestBed.inject(AuthService) as any)['currentUser'].set({ id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
      fixture.detectChanges();
    }
    function load(): void {
      httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
      fixture.detectChanges();
    }
    const table = () => el.querySelector('.table')!;
    const button = (label: string) => Array.from(el.querySelectorAll('button')).find(({ ariaLabel, textContent }) => (ariaLabel ?? textContent!.trim()) === label)!;
    const press = async (label: string) => {
      button(label).focus();
      button(label).click();
      fixture.detectChanges();
      await fixture.whenStable();
    };

    it('has the party above on a tablet held upright, with how current it is said once', () => {
      show(false);
      load();

      expect(table().classList).toContain('is-upright');
      expect(table().classList).not.toContain('page-bare');
      expect(el.querySelectorAll('app-live-status')).toHaveLength(1);
      expect(el.querySelector('aside')!.getAttribute('role')).toBeNull();
    });

    it('gives the Journal on such a tablet room from the party and the pinned rules', async () => {
      show(false);
      load();
      const isShort = () => [...el.querySelectorAll('.is-short')].map(({ localName }) => localName);
      expect(isShort()).toContain('app-sheet-viewer-panel');
      expect(button('Pinned rules').ariaExpanded).toBe('false');

      await press('Rules');
      expect(isShort()).toEqual([]);
      expect(button('Pinned rules')).toBeUndefined();
    });

    it('gives a phone its own class, and the party as the panel of its tab', () => {
      show(true);
      load();
      const party = el.querySelector('aside')!;

      expect(table().classList).toContain('is-phone');
      expect(party.getAttribute('role')).toBe('tabpanel');
      expect(party.getAttribute('aria-labelledby')).toBe(el.querySelector('#stage-tab-party')!.id);
      expect(el.querySelectorAll('app-live-status')).toHaveLength(1);
    });

    it('reorders the tabs of a phone from the top row, which gets the focus back', async () => {
      show(true);
      load();

      await press('Reorder tabs');
      expect(el.querySelector('.tabs__item.is-movable')).toBeTruthy();
      expect(button('Reorder tabs')).toBeUndefined();

      await press('Done');
      expect(el.querySelector('.tabs__item.is-movable')).toBeNull();
      expect(document.activeElement).toBe(button('Reorder tabs'));
    });

    it('has the way back and no menu from the start on a phone', () => {
      show(true);
      const loading = el.querySelector('.loading')!;

      expect(loading.classList).toContain('page-bare');
      expect(loading.querySelector('a[aria-label="Back to campaign"]')!.getAttribute('href')).toBe('/campaign/1');
      load();
    });
  });

  describe('keeping itself current', () => {
    const checkAgain = () => httpTesting.expectOne(r => r.url.endsWith('/campaigns/1'));

    function openPage(): void {
      setup();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (TestBed.inject(AuthService) as any)['currentUser'].set({ id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
      fixture.detectChanges();
      checkAgain().flush(buildCampaign());
      fixture.detectChanges();
    }

    it('shows what another GM changed', () => {
      openPage();
      checkAgain().flush(buildCampaign({ fear: 9, gmNotes: 'theirs', gmNotesVersion: 1 }));
      fixture.detectChanges();

      expect(el.querySelector('.fear__value')?.textContent).toBe('9');
      expect(notes().newer()?.text).toBe('theirs');
    });

    it.each([
      [401, 'You are signed out'],
      [403, 'You are no longer a GM of this campaign'],
      [404, 'This campaign no longer exists'],
    ])('says why it stopped after a %i, and keeps the page and the typed notes', (status, reason) => {
      openPage();
      notes().type('typed');
      checkAgain().flush('no', { status, statusText: 'Refused' });
      fixture.detectChanges();

      expect(el.querySelector('.top__messages app-save-problem')?.textContent).toContain(reason);
      expect(notes().text()).toBe('typed');
      fixture.destroy();
      httpTesting.match(r => r.url.includes('/gm-notes')).forEach(request => request.flush(buildCampaign()));
      localStorage.clear();
    });

    it('holds up closing the tab until a change to Fear is saved, but not a link', () => {
      openPage();
      const closeTab = () => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(closeTab()).toBe(false);

      // It waits for the first check.
      el.querySelector<HTMLButtonElement>('[aria-label="Gain a Fear"]')!.click();
      expect(closeTab()).toBe(true);
      expect(component.canLeave()).toBe(true);

      checkAgain().flush(buildCampaign());
      httpTesting.expectOne(r => r.url.endsWith('/fear')).flush(buildCampaign({ fear: 4 }));
      expect(closeTab()).toBe(false);
    });

    describe('with a change that could not be saved', () => {
      const FAILED = { status: 500, statusText: 'Server Error' };
      const question = () => el.querySelector('app-confirm-dialog')?.textContent;

      function failFear(): void {
        el.querySelector<HTMLButtonElement>('[aria-label="Gain a Fear"]')!.click();
        httpTesting.expectOne(r => r.url.endsWith('/fear')).flush('no', FAILED);
      }

      beforeEach(() => {
        openPage();
        checkAgain().flush(buildCampaign());
        httpTesting.expectOne(r => r.url.includes('/countdowns')).flush([
          { id: 8, campaignId: 1, name: 'Ritual', type: 'STANDARD', loopBehavior: 'NONE', startingValue: 6, currentValue: 5, displayOrder: 0 },
        ]);
        fixture.detectChanges();
      });

      it('names Fear and countdowns in the one question, and keeps both when the GM stays', async () => {
        failFear();
        el.querySelector<HTMLButtonElement>('[aria-label="Tick Ritual down by 1"]')!.click();
        httpTesting.expectOne(r => r.url.endsWith('/countdowns/8/value')).flush('no', FAILED);
        const answer = component.canLeave();
        fixture.detectChanges();

        expect(question()).toContain('Fear 4; Countdown: Ritual');
        expect(el.querySelectorAll('app-confirm-dialog')).toHaveLength(1);
        component.onLeavingAnswered(false);
        fixture.detectChanges();
        expect(await answer).toBe(false);
        expect(el.querySelector('.fear__value')?.textContent).toBe('4');
        expect(el.querySelector('.chip__value')?.textContent).toBe('4');
        expect(el.querySelector('[aria-label="Try again to save Fear"]')).toBeTruthy();
        expect(el.querySelector('[aria-label="Try again. Ritual is not saved."]')).toBeTruthy();
      });

      it('goes on by itself once Fear is saved after all', async () => {
        failFear();
        fixture.detectChanges();
        const answer = component.canLeave();
        el.querySelector<HTMLButtonElement>('[aria-label="Try again to save Fear"]')!.click();
        httpTesting.expectOne(r => r.url.endsWith('/fear')).flush(buildCampaign({ fear: 4 }));
        fixture.detectChanges();

        expect(await answer).toBe(true);
      });

      it('holds up closing the tab while a countdown is being saved', () => {
        el.querySelector<HTMLButtonElement>('[aria-label="Tick Ritual down by 1"]')!.click();
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
        expect(component.canLeave()).toBe(true);
      });
    });

    it('does not check for a user who is not a game master', () => {
      setup();
      fixture.detectChanges();
      checkAgain().flush(buildCampaign());
      fixture.detectChanges();

      httpTesting.expectNone(() => true);
    });

    it('does nothing with a campaign that arrives after the GM left', () => {
      setup();
      fixture.detectChanges();
      const request = checkAgain();
      fixture.destroy();

      expect(request.cancelled).toBe(true);
    });
  });

  it('leaves a copy of notes on the device alone when the user is no longer a game master', () => {
    localStorage.setItem('gm-notes:2:1:0', JSON.stringify({ text: 'typed', version: 0, unanswered: null }));
    setup();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (TestBed.inject(AuthService) as any)['currentUser'].set({ id: 2, username: 'player1', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' });
    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
    fixture.detectChanges();

    httpTesting.expectNone(r => r.url.includes('/gm-notes'));
    expect(localStorage.getItem('gm-notes:2:1:0')).toContain('typed');
    localStorage.clear();
  });

  describe('leaving with unsaved notes', () => {
    function signIn(user: object | null = { id: 1, username: 'gm_user', email: '', role: 'USER', createdAt: '', lastModifiedAt: '' }): void {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (TestBed.inject(AuthService) as any)['currentUser'].set(user);
    }

    function typeNotes(): void {
      setup();
      signIn();
      fixture.detectChanges();
      httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush(buildCampaign());
      // The first check. A save waits for its answer.
      httpTesting.expectOne(r => r.url.endsWith('/campaigns/1')).flush(buildCampaign());
      fixture.detectChanges();
      notes().type('typed');
    }

    afterEach(() => {
      vi.restoreAllMocks();
      fixture.destroy();
      httpTesting.match(r => r.url.includes('/gm-notes')).forEach(request => request.flush(buildCampaign()));
      localStorage.clear();
    });

    it('does not ask when the device keeps a copy', () => {
      typeNotes();

      expect(component.canLeave()).toBe(true);
    });

    it('asks when the device could not keep a copy', async () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
      typeNotes();

      const answer = component.canLeave();
      fixture.detectChanges();
      expect(el.querySelector('app-confirm-dialog')).toBeTruthy();
      component.onLeavingAnswered(false);
      fixture.detectChanges();

      expect(await answer).toBe(false);
      expect(el.querySelector('app-confirm-dialog')).toBeNull();
    });

    it('goes on by itself once the notes are saved while it asks', async () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
      typeNotes();
      const answer = component.canLeave();
      notes().save();
      httpTesting.expectOne(r => r.url.includes('/gm-notes')).flush(buildCampaign({ gmNotes: 'typed', gmNotesVersion: 1 }));
      fixture.detectChanges();

      expect(await answer).toBe(true);
      expect(el.querySelector('app-confirm-dialog')).toBeNull();
    });

    describe('and a fight', () => {
      /** The page and the fight outlive each other, so any run will do. */
      function failMark(): void {
        const fight = TestBed.inject(Fights).get(5);
        fight.load();
        httpTesting.expectOne(r => r.url.endsWith('/encounter-runs/5')).flush({
          id: 5, encounterId: 1, encounterName: 'Mill cellar', startedById: 1, status: 'ACTIVE', startedAt: '', createdAt: '', lastModifiedAt: '',
          adversaries: [{
            id: 50, adversaryId: 1, label: 'Grub', hitPointsMarked: 0, hitPointMax: 6, stressMarked: 0, stressMax: 3,
            tokens: 0, spotlightsTaken: 0, conditions: [], isDefeated: false, displayOrder: 0,
          }],
        });
        fight.change(50, () => ({ tokens: 2 }));
      }

      const answerMark = (status: number) =>
        httpTesting.expectOne(r => r.url.includes('/adversaries/50')).flush('no', { status, statusText: 'Refused' });
      const question = () => el.querySelector('app-confirm-dialog')?.textContent;

      it('does not ask while a mark is still being saved', () => {
        typeNotes();
        failMark();

        expect(component.canLeave()).toBe(true);
        answerMark(500);
      });

      it('names a mark that failed, and lets go of it when the GM leaves', async () => {
        typeNotes();
        failMark();
        answerMark(500);

        const answer = component.canLeave();
        fixture.detectChanges();
        expect(question()).toContain('Grub (Tokens) in Mill cellar');
        expect(question()).not.toContain('notes');
        component.onLeavingAnswered(true);

        expect(await answer).toBe(true);
        expect(component.canLeave()).toBe(true);
      });

      it('does not bring up Fear again after the GM left without it', async () => {
        typeNotes();
        const changes = TestBed.inject(UnsavedChanges);
        fixture.componentRef.injector.get(GmScreenContext).setFear(5);
        httpTesting.expectOne(r => r.method === 'PATCH' && r.url.endsWith('/fear')).flush('no', { status: 500, statusText: 'Refused' });
        expect(changes.text()).toBe('Fear 5');

        const answer = component.canLeave();
        component.onLeavingAnswered(true);
        await answer;

        expect(changes.text()).toBe('');
      });

      it('keeps the failed mark when the GM stays', async () => {
        typeNotes();
        failMark();
        answerMark(500);
        const answer = component.canLeave();
        component.onLeavingAnswered(false);

        expect(await answer).toBe(false);
        expect(TestBed.inject(Fights).failedText()).toBe('Grub (Tokens) in Mill cellar');
      });

      it('does not ask after signing out, and keeps notes and marks for the next time', () => {
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
        typeNotes();
        failMark();
        answerMark(500);
        signIn(null);

        expect(component.canLeave()).toBe(true);
        fixture.destroy();
        httpTesting.expectNone(r => r.url.includes('/gm-notes'));

        signIn();
        fixture = createScreen();
        fixture.detectChanges();
        httpTesting.expectOne(r => r.url.endsWith('/campaigns/1')).flush(buildCampaign());
        fixture.detectChanges();

        expect(notes().text()).toBe('typed');
        expect(TestBed.inject(Fights).failedText()).toBe('Grub (Tokens) in Mill cellar');
      });

      it('names both in one question', () => {
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
        typeNotes();
        failMark();
        answerMark(500);
        component.canLeave();
        fixture.detectChanges();

        expect(question()).toContain('Your last notes');
        expect(question()).toContain('Grub (Tokens) in Mill cellar');
        expect(el.querySelectorAll('app-confirm-dialog')).toHaveLength(1);
      });

      it('answers an open question with "stay" when the GM tries to leave again', async () => {
        typeNotes();
        failMark();
        answerMark(500);
        const first = component.canLeave();
        const second = component.canLeave();
        component.onLeavingAnswered(true);

        expect(await first).toBe(false);
        expect(await second).toBe(true);
      });

      it('can also ask on a page that shows no campaign', () => {
        setup();
        signIn();
        failMark();
        fixture.detectChanges();
        httpTesting.expectOne(r => r.url.includes('/campaigns/1')).flush('no', { status: 500, statusText: 'Refused' });
        answerMark(500);
        component.canLeave();
        fixture.detectChanges();

        expect(question()).toContain('Grub (Tokens) in Mill cellar');
      });
    });

    it('holds up closing the tab when the device could not keep a copy', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
      typeNotes();
      const event = new Event('beforeunload', { cancelable: true });

      window.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });
  });

  it('should show a load-error state when the campaign fails to load', () => {
    setup();
    fixture.detectChanges();
    httpTesting.expectOne(r => r.url.includes('/campaigns/1'))
      .flush('Not Found', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(el.querySelector('.error__title')?.textContent?.trim()).toBe('Campaign Not Found');
  });
});
