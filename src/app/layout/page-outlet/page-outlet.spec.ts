import { Location } from '@angular/common';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Route, Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { routes } from '../../app.routes';
import { noticeSessionEnd } from '../../core/interceptors/session-end.interceptor';
import { SIGN_IN, signIn as signInData } from '../../core/models/sign-in-copy.model';
import { AuthService } from '../../core/services/auth.service';
import { environment } from '../../../environments/environment';
import { PageOutlet } from './page-outlet';

const INVITE = 'made-up-invite';

const ASKING: [address: string, page: keyof typeof SIGN_IN][] = [
  ['/reference?type=WEAPON&filters=%7B%22tier%22:2%7D', 'reference'],
  ['/encounters', 'encounters'],
  ['/encounters/new?campaign=3', 'buildEncounter'],
  ['/encounters/5/edit', 'buildEncounter'],
  ['/encounters/5/run?fight=8', 'runEncounter'],
  ['/items/new', 'createItem'],
  ['/items/weapon/7/edit?returnTo=%2Fcharacter%2F3', 'editItem'],
  ['/create-character', 'createCharacter'],
  ['/character/3', 'character'],
  ['/character/3/level-up', 'levelUp'],
  ['/character/3/level-down', 'levelDown'],
  ['/profile', 'profile'],
  ['/profile/4', 'otherProfile'],
  ['/campaigns', 'campaigns'],
  ['/campaigns/create', 'createCampaign'],
  [`/campaigns/join/${INVITE}`, 'joinCampaign'],
  ['/campaign/5/gm-screen', 'campaignGmScreen'],
  ['/campaign/5', 'campaign'],
  ['/admin/cards', 'admin'],
];

/** These work without a user, or are part of signing in. `player/:id` only leads to a profile. */
const OPEN_TO_ALL = ['', 'gm-screen', 'preferences', 'auth', 'auth/callback', 'choose-username', 'player/:id', '403', '**'];

const USER = { id: 1, username: 'tester', role: 'ADMIN', email: 'tester@example.com', createdAt: '', lastModifiedAt: '', usernameChosen: true };

describe('PageOutlet', () => {
  let fixture: ComponentFixture<PageOutlet>;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors([noticeSessionEnd])),
        provideHttpClientTesting(),
      ],
    });
    fixture = TestBed.createComponent(PageOutlet);
    fixture.autoDetectChanges();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    document.body.append(fixture.nativeElement);
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  const element = () => fixture.nativeElement as HTMLElement;
  const heading = () => element().querySelector('app-sign-in-prompt h1')?.textContent ?? null;
  const page = () => element().querySelector('router-outlet')?.nextElementSibling ?? null;
  const pause = () => new Promise(resolve => setTimeout(resolve));

  /** Answers every check of the session, as each guard on the way makes one. */
  async function open(address: string, answer: 'user' | 'signed out' | 'no answer', user = USER): Promise<void> {
    await settle(router.navigateByUrl(address), answer, user);
  }

  async function settle(navigation: Promise<boolean>, answer: 'user' | 'signed out' | 'no answer', user = USER): Promise<void> {
    let isDone = false;
    void navigation.finally(() => (isDone = true));
    while (!isDone) {
      await pause();
      for (const check of http.match(`${environment.apiUrl}/auth/me`)) {
        if (answer === 'user') check.flush(user);
        else check.flush(null, { status: answer === 'signed out' ? 401 : 500, statusText: 'No' });
      }
    }
    fixture.detectChanges();
  }

  it('knows for every route whether it needs a user', () => {
    const undecided = (routes[0].children as Route[])
      .filter(route => !route.data?.['signIn'] && !OPEN_TO_ALL.includes(route.path ?? ''));
    expect(undecided).toEqual([]);
  });

  describe.each(ASKING)('%s', (address, copy) => {
    it('asks a visitor to sign in, keeps the address and requests nothing', async () => {
      await open(address, 'signed out');

      expect(heading()).toBe(SIGN_IN[copy].heading);
      expect(page()).toBeNull();
      const link = new URL(element().querySelector('a')!.href);
      expect(link.pathname).toBe('/auth');
      expect(link.searchParams.get('returnTo')).toBe(router.url);
      expect(router.url.split('?')[0]).toBe(address.split('?')[0]);
      http.verify();
    });

    it('shows nothing until it is known who is signed in', async () => {
      const navigation = router.navigateByUrl(address);
      await pause();
      fixture.detectChanges();
      expect(heading()).toBeNull();
      expect(page()).toBeNull();

      await settle(navigation, 'signed out');
      expect(heading()).toBe(SIGN_IN[copy].heading);
    });

    it('shows the page to a user', async () => {
      await open(address, 'user');
      expect(heading()).toBeNull();
      expect(page()).not.toBeNull();
    });

    it('does not take a server that fails for a visitor', async () => {
      await open(address, 'no answer');
      expect(heading()).toBeNull();
    });
  });

  it.each(['/', '/gm-screen', '/preferences', '/auth', '/nowhere'])('leaves %s open to everybody', async address => {
    await open(address, 'signed out');
    expect(heading()).toBeNull();
    expect(page()).not.toBeNull();
  });

  it('goes from one page that asks to another, and on to one that does not', async () => {
    await open('/encounters/new', 'signed out');
    await open('/campaigns', 'signed out');
    expect(heading()).toBe(SIGN_IN.campaigns.heading);

    await open('/preferences', 'signed out');
    expect(heading()).toBeNull();
    expect(page()?.tagName).toBe('APP-PREFERENCES');
    http.verify();
  });

  describe('when the code of a page does not load', () => {
    const returnTo = () => {
      const link = element().querySelector('app-sign-in-prompt a')?.getAttribute('href');
      return link ? new URL(link, 'http://x').searchParams.get('returnTo') : null;
    };
    let failToLoad: () => void;

    beforeEach(() => {
      const children = router.config[0].children!;
      router.resetConfig([
        ...children.filter(route => ['preferences', 'encounters'].includes(route.path!)),
        { path: 'late', data: signInData('reference'), loadComponent: () => new Promise<never>((_, reject) => (failToLoad = () => reject(new Error('gone')))) },
      ]);
      TestBed.inject(AuthService).clearUser();
    });

    it.each(['/preferences', '/encounters'])('stays at %s, and asks for nothing else', async address => {
      await router.navigateByUrl(address);
      fixture.detectChanges();
      const before = heading();

      const navigation = router.navigateByUrl('/late').catch(() => 'failed');
      await pause();
      fixture.detectChanges();
      expect(heading()).toBe(SIGN_IN.reference.heading);
      expect(returnTo()).toBe('/late');

      failToLoad();
      expect(await navigation).toBe('failed');
      fixture.detectChanges();
      expect(router.url).toBe(address);
      expect(heading()).toBe(before);
      expect(returnTo()).toBe(before && address);
      expect(page()?.tagName ?? null).toBe(before ? null : 'APP-PREFERENCES');
    });

    it('stays too when the visitor changes their mind before it is there', async () => {
      await router.navigateByUrl('/preferences');
      void router.navigateByUrl('/late');
      await pause();
      await router.navigateByUrl('/preferences');
      fixture.detectChanges();
      expect(heading()).toBeNull();
      expect(page()?.tagName).toBe('APP-PREFERENCES');
    });
  });

  describe('signing in', () => {
    function signIn(user = USER): void {
      element().querySelector<HTMLElement>('.dev-login-btn')!.click();
      http.expectOne(`${environment.apiUrl}/auth/dev-login`).flush(user);
    }

    async function followPrompt(address: string): Promise<void> {
      await open(address, 'signed out');
      const link = element().querySelector('a')!.getAttribute('href')!;
      await open(link, 'signed out');
    }

    /** What the click has started. The router says when it is done. */
    async function arrive(user = USER): Promise<void> {
      for (let i = 0; i < 20; i++) {
        await pause();
        http.match(`${environment.apiUrl}/auth/me`).forEach(check => check.flush(user));
      }
      fixture.detectChanges();
    }

    it.each(ASKING)('leads back to %s', async address => {
      await followPrompt(address);
      const asked = new URL(router.url, 'http://x').searchParams.get('returnTo');
      signIn();
      await arrive();
      expect(router.url).toBe(asked);
      expect(heading()).toBeNull();
    });

    it('joins the campaign of an invite, once, also after choosing a username', async () => {
      const newUser = { ...USER, role: 'USER', usernameChosen: false };
      await followPrompt(`/campaigns/join/${INVITE}`);
      signIn(newUser);
      await arrive(newUser);
      expect(router.url).toMatch(/^\/choose-username\?/);

      const name = element().querySelector<HTMLInputElement>('#username')!;
      name.value = 'newcomer';
      name.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      element().querySelector<HTMLElement>('.auth-submit')!.click();
      http.expectOne(`${environment.apiUrl}/auth/choose-username`).flush(USER);
      await arrive();

      expect(router.url).toBe(`/campaigns/join/${INVITE}`);
      const join = http.expectOne(request => request.url.endsWith(`/campaigns/join/${INVITE}`));
      expect(join.request.method).toBe('POST');
      join.flush({ campaignId: 5, campaignName: 'Dragon Slayers', message: '' });
      fixture.detectChanges();
      expect(page()?.textContent).toContain('Welcome to the Party!');
      http.verify();
    });
  });

  describe('when the session ends while a page is open', () => {
    const refuse = (method: 'GET' | 'DELETE' = 'GET') => {
      TestBed.inject(HttpClient).request(method, `${environment.apiUrl}/dh/anything`).subscribe({ error: () => undefined });
      http.expectOne(`${environment.apiUrl}/dh/anything`).flush(null, { status: 401, statusText: 'Unauthorized' });
      fixture.detectChanges();
    };

    it.each(['/reference', '/campaigns', '/encounters', '/profile', '/profile/4'])('asks in place of %s, and says so to a screen reader', async address => {
      await open(address, 'user');
      refuse();
      expect(heading()).not.toBeNull();
      expect(document.activeElement).toBe(element().querySelector('h1'));
      expect(TestBed.inject(AuthService).isSignedOut()).toBe(true);
    });

    it.each(['/create-character', '/items/new', '/encounters/new', '/campaigns/create', '/character/3', '/campaign/5/gm-screen', '/campaign/5'])(
      'leaves %s alone, which may hold unsaved work', async address => {
        await open(address, 'user');
        refuse();
        expect(heading()).toBeNull();
        expect(TestBed.inject(AuthService).isLoggedIn()).toBe(true);
      });

    it('asks in place of a campaign that can no longer be loaded', async () => {
      await open('/campaign/5', 'user');
      http.expectOne(request => request.url.endsWith('/dh/campaigns/5')).flush(null, { status: 401, statusText: 'Unauthorized' });
      fixture.detectChanges();
      expect(heading()).toBe(SIGN_IN.campaign.heading);
    });

    it.each([403, 404, 500])('leaves the page to deal with status %i', async status => {
      await open('/campaigns', 'user');
      http.expectOne(request => request.url.includes('/dh/campaigns/mine')).flush(null, { status, statusText: 'No' });
      fixture.detectChanges();
      expect(heading()).toBeNull();
      expect(page()?.tagName).toBe('APP-CAMPAIGNS');
    });
  });

  it('keeps the invite out of the title', async () => {
    await open(`/campaigns/join/${INVITE}`, 'signed out');
    expect(document.title).not.toContain(INVITE);
    expect(TestBed.inject(Location).path()).toBe(`/campaigns/join/${INVITE}`);
  });
});
