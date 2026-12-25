import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { vi } from 'vitest';
import { Navbar } from './navbar';
import { EscapeStack } from '../../shared/services/escape-stack.service';
import { AuthService } from '../../core/services/auth.service';
import { SIGN_IN } from '../../core/models/sign-in-copy.model';
import { SignInReturn } from '../../core/services/sign-in-return.service';
import { SignOut } from '../../core/services/sign-out.service';
import { CampaignResponse } from '../../shared/models/campaign-api.model';

describe('Navbar', () => {
  let component: Navbar;
  let fixture: ComponentFixture<Navbar>;
  let authService: AuthService;
  let httpMock: HttpTestingController;
  let router: Router;
  /** Once what was opened has joined the list that Escape goes to. */
  const press = (event: KeyboardEvent) => {
    fixture.detectChanges();
    document.dispatchEvent(event);
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Navbar],
      providers: [
        AuthService,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([])
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Navbar);
    component = fixture.componentInstance;
    authService = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('onLogout', () => {
    const page = () => fixture.nativeElement as HTMLElement;
    let finish: () => void;
    let signOut: SignOut;

    beforeEach(() => {
      signOut = TestBed.inject(SignOut);
      vi.spyOn(signOut, 'start').mockReturnValue(new Promise(resolve => (finish = resolve)));
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      document.body.appendChild(page());
      fixture.detectChanges();
    });

    afterEach(() => page().remove());

    it.each([
      ['.nav-user-btn', '.nav-user-menu'],
      ['.nav-burger', '.nav-mobile-menu'],
    ])('closes the menu opened with %s and gives the focus back to a user who stayed', async (opener, menu) => {
      page().querySelector<HTMLButtonElement>(opener)!.click();
      fixture.detectChanges();
      [...page().querySelectorAll<HTMLButtonElement>(`${menu} button`)].find(button => button.textContent?.trim() === 'Logout')!.click();
      fixture.detectChanges();
      expect(signOut.start).toHaveBeenCalledTimes(1);
      expect(component.isUserMenuOpen() || component.isMobileMenuOpen()).toBe(false);

      finish();
      await signOut.start();
      TestBed.tick();
      expect(document.activeElement).toBe(page().querySelector(opener));
    });

    it('says that it is signing out, and takes no clicks meanwhile', () => {
      signOut.isUnderway.set(true);
      fixture.detectChanges();

      expect(page().querySelector('[role="status"]')?.textContent).toBe('Saving and signing out…');
      expect(page().querySelector('nav')?.inert).toBe(true);
    });

    it('asks what the sign-out has to ask, outside the bar', () => {
      const answer = vi.spyOn(signOut, 'answer');
      signOut.isUnderway.set(true);
      signOut.question.set({ title: 'Sign out?', message: 'Fear 5 is lost.', confirmLabel: 'Sign out' });
      fixture.detectChanges();
      const dialog = page().querySelector(':scope > app-confirm-dialog')!;
      const press = (text: string) => [...dialog.querySelectorAll('button')].find(button => button.textContent?.trim() === text)!.click();
      expect(dialog.textContent).toContain('Fear 5 is lost.');
      expect(page().querySelector('[role="status"]')).toBeNull();

      press('Sign out');
      press('Stay');
      expect(answer.mock.calls).toEqual([[true], [false]]);
    });
  });

  describe('admin link', () => {
    it('should show admin link when user is admin', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      vi.spyOn(authService, 'isAdmin').mockReturnValue(true);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const adminLink = compiled.querySelector('a[routerLink="/admin"]');
      expect(adminLink).toBeTruthy();
    });

    it('should not show admin link when user is not admin', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      vi.spyOn(authService, 'isAdmin').mockReturnValue(false);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const adminLink = compiled.querySelector('a[routerLink="/admin"]');
      expect(adminLink).toBeFalsy();
    });
  });

  describe('profile link', () => {
    it('should render profile as routerLink inside user menu', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isUserMenuOpen.set(true);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const profileLink = compiled.querySelector('a[routerLink="/profile"]');
      expect(profileLink).toBeTruthy();
    });
  });

  describe('user menu', () => {
    it('should start with user menu closed', () => {
      fixture.detectChanges();
      expect(component.isUserMenuOpen()).toBe(false);
    });

    it('should toggle user menu when avatar button is clicked', () => {
      fixture.detectChanges();
      component.toggleUserMenu();
      expect(component.isUserMenuOpen()).toBe(true);
      component.toggleUserMenu();
      expect(component.isUserMenuOpen()).toBe(false);
    });

    it('should close user menu when closeUserMenu is called', () => {
      fixture.detectChanges();
      component.isUserMenuOpen.set(true);
      component.closeUserMenu();
      expect(component.isUserMenuOpen()).toBe(false);
    });

    it('should render user menu button when logged in', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      const btn = fixture.nativeElement.querySelector('.nav-user-btn');
      expect(btn).toBeTruthy();
    });

    it('should not render user menu button when logged out', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(false);
      fixture.detectChanges();
      const btn = fixture.nativeElement.querySelector('.nav-user-btn');
      expect(btn).toBeFalsy();
    });

    it('should show Profile and Logout when user menu is open', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isUserMenuOpen.set(true);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const items = compiled.querySelectorAll('.nav-user-menu-item');
      const texts = Array.from(items).map(el => el.textContent?.trim());
      expect(texts).toContain('Profile');
      expect(texts).toContain('Logout');
    });

    it('should close user menu when clicking outside', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isUserMenuOpen.set(true);
      fixture.detectChanges();
      fixture.nativeElement.querySelector('.nav-logo').click();
      fixture.detectChanges();
      expect(component.isUserMenuOpen()).toBe(false);
    });

    it('goes to the start page inside the app, so that a page can finish or ask first', () => {
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      fixture.detectChanges();

      fixture.nativeElement.querySelector('.nav-logo').dispatchEvent(click);

      expect(click.defaultPrevented).toBe(true);
      expect(router.serializeUrl(navigate.mock.calls[0][0] as UrlTree)).toBe('/');
    });

    it('should close user menu on Escape key', () => {
      component.isUserMenuOpen.set(true);
      press(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(component.isUserMenuOpen()).toBe(false);
    });

    it('should stay open on an Escape that something else on the page has used', () => {
      component.isUserMenuOpen.set(true);
      const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      escape.preventDefault();
      press(escape);

      expect(component.isUserMenuOpen()).toBe(true);
    });

    it('should return focus to the user button when the user menu closes via Escape', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isUserMenuOpen.set(true);
      fixture.detectChanges();

      press(new KeyboardEvent('keydown', { key: 'Escape' }));

      const userBtn = fixture.nativeElement.querySelector('.nav-user-btn');
      expect(document.activeElement).toBe(userBtn);
    });
  });

  describe('Reference link', () => {
    it('should render Reference link when logged in', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const links = compiled.querySelectorAll('a[routerLink="/reference"]');
      expect(links.length).toBeGreaterThan(0);
    });

    it('should render Reference link when logged out', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(false);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const links = compiled.querySelectorAll('a[routerLink="/reference"]');
      expect(links.length).toBeGreaterThan(0);
    });
  });

  describe('Sign In link', () => {
    it.each([true, false])('takes the place of the page in the history only if that page asks for it: %s', isAsking => {
      TestBed.inject(SignInReturn).prompt.set(isAsking ? SIGN_IN.reference : null);
      component.isMobileMenuOpen.set(true);
      fixture.detectChanges();
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      const links = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a[routerLink="/auth"]');
      links.forEach(link => link.click());

      expect(links.length).toBe(2);
      expect(navigate.mock.calls.map(([, extras]) => extras?.replaceUrl)).toEqual([isAsking, isAsking]);
    });
  });

  describe('GM Screen', () => {
    const userId = 7;
    let navigate: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    });

    function signIn(): void {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      vi.spyOn(authService, 'user').mockReturnValue({ id: userId, username: 'gm' } as never);
      fixture.detectChanges();
    }

    function campaign(id: number, extra: Partial<CampaignResponse> = {}): CampaignResponse {
      return { id, name: `Campaign ${id}`, gameMasterIds: [userId], isEnded: false, ...extra } as CampaignResponse;
    }

    function el(): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    function gmButton(): HTMLButtonElement {
      return el().querySelector('.nav-links .nav-gm button')!;
    }

    function requestCampaigns() {
      return httpMock.expectOne(r => r.url.endsWith('/dh/campaigns/mine'));
    }

    function choose(campaigns: CampaignResponse[]): void {
      gmButton().click();
      requestCampaigns().flush({ content: campaigns });
      fixture.detectChanges();
    }

    function listed(): string[] {
      return Array.from(el().querySelectorAll('.nav-links .nav-gm a'), a => a.getAttribute('href')!);
    }

    it('is a plain link to the reference when signed out', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(false);
      fixture.detectChanges();

      expect(el().querySelector('.nav-links a[href="/gm-screen"]')).toBeTruthy();
    });

    it('asks for nothing until it is used', () => {
      signIn();

      httpMock.expectNone(r => r.url.endsWith('/dh/campaigns/mine'));
    });

    it('asks again from "Try again" after a failed load', () => {
      signIn();
      gmButton().click();
      requestCampaigns().flush('', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      el().querySelector<HTMLButtonElement>('.nav-links .nav-gm-retry')!.click();
      requestCampaigns().flush({ content: [campaign(1), campaign(2)] });
      fixture.detectChanges();

      expect(listed()).toEqual(['/campaign/1/gm-screen', '/campaign/2/gm-screen']);
      expect(document.activeElement).toBe(gmButton());
    });

    it('opens the screen of the one campaign the user runs', () => {
      signIn();

      choose([campaign(1, { gameMasterIds: [99] }), campaign(2), campaign(3, { isEnded: true })]);

      expect(navigate).toHaveBeenCalledWith(['/campaign', 2, 'gm-screen']);
    });

    it('opens the reference for a user who runs no campaign', () => {
      signIn();

      choose([campaign(1, { gameMasterIds: [99] })]);

      expect(navigate).toHaveBeenCalledWith(['/gm-screen']);
    });

    it('lists the campaigns of a user who runs several', () => {
      signIn();

      choose([campaign(1), campaign(2), campaign(3, { gameMasterIds: [99] })]);

      expect(listed()).toEqual(['/campaign/1/gm-screen', '/campaign/2/gm-screen']);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('closes the list on a second click', () => {
      signIn();
      choose([campaign(1), campaign(2)]);

      gmButton().click();
      fixture.detectChanges();

      expect(listed()).toEqual([]);
    });

    it('closes the list on Escape and returns focus to the button', () => {
      signIn();
      choose([campaign(1), campaign(2)]);

      press(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      expect(listed()).toEqual([]);
      expect(document.activeElement).toBe(gmButton());
    });

    it('says so and offers the reference when the campaigns cannot be loaded', () => {
      signIn();

      gmButton().click();
      requestCampaigns().flush(null, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(el().querySelector('[role="alert"]')?.textContent).toContain('didn\'t load');
      expect(listed()).toEqual(['/gm-screen']);
    });

    it('drops a request still on its way when the user clicks elsewhere', () => {
      signIn();
      gmButton().click();

      el().querySelector<HTMLElement>('.nav-logo')!.addEventListener('click', e => e.preventDefault());
      el().querySelector<HTMLElement>('.nav-logo')!.click();

      expect(requestCampaigns().cancelled).toBe(true);
    });

    it('lists the campaigns inside the phone menu, which stays open', () => {
      signIn();
      component.toggleMobileMenu();
      fixture.detectChanges();

      el().querySelector<HTMLButtonElement>('.nav-mobile-menu .nav-gm button')!.click();
      requestCampaigns().flush({ content: [campaign(1), campaign(2)] });
      fixture.detectChanges();

      expect(el().querySelectorAll('.nav-mobile-menu .nav-gm a').length).toBe(2);
    });

    it('closes the phone menu when the user moves to another page', async () => {
      router.resetConfig([{ path: 'elsewhere', children: [] }]);
      signIn();
      component.toggleMobileMenu();

      await router.navigateByUrl('/elsewhere');

      expect(component.isMobileMenuOpen()).toBe(false);
    });
  });

  describe('Encounters link', () => {
    it('is shown when signed in, on both menus', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isMobileMenuOpen.set(true);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('a[href="/encounters"]').length).toBe(2);
    });

    it('is not shown when signed out', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(false);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('a[href="/encounters"]')).toBeNull();
    });
  });

  describe('dropdown', () => {
    it('should start with dropdown closed', () => {
      fixture.detectChanges();
      expect(component.isDropdownOpen()).toBe(false);
    });

    it('should toggle dropdown when plus button is clicked', () => {
      fixture.detectChanges();
      component.toggleDropdown();
      expect(component.isDropdownOpen()).toBe(true);
      component.toggleDropdown();
      expect(component.isDropdownOpen()).toBe(false);
    });

    it('should close dropdown when closeDropdown is called', () => {
      fixture.detectChanges();
      component.isDropdownOpen.set(true);
      component.closeDropdown();
      expect(component.isDropdownOpen()).toBe(false);
    });

    it('should navigate to create-character and close dropdown when onCreateCharacter is called', () => {
      const navigateSpy = vi.spyOn(router, 'navigate');
      component.isDropdownOpen.set(true);

      component.onCreateCharacter();

      expect(navigateSpy).toHaveBeenCalledWith(['/create-character']);
      expect(component.isDropdownOpen()).toBe(false);
    });

    it('should navigate to campaigns/create and close dropdown when onCreateCampaign is called', () => {
      const navigateSpy = vi.spyOn(router, 'navigate');
      component.isDropdownOpen.set(true);

      component.onCreateCampaign();

      expect(navigateSpy).toHaveBeenCalledWith(['/campaigns/create']);
      expect(component.isDropdownOpen()).toBe(false);
    });

    it('should navigate to the encounter builder and close dropdown when onCreateEncounter is called', () => {
      const navigateSpy = vi.spyOn(router, 'navigate');
      component.isDropdownOpen.set(true);

      component.onCreateEncounter();

      expect(navigateSpy).toHaveBeenCalledWith(['/encounters/new']);
      expect(component.isDropdownOpen()).toBe(false);
    });

    it('should navigate to the item builder and close dropdown when onCreateItem is called', () => {
      const navigateSpy = vi.spyOn(router, 'navigate');
      component.isDropdownOpen.set(true);

      component.onCreateItem();

      expect(navigateSpy).toHaveBeenCalledWith(['/items/new']);
      expect(component.isDropdownOpen()).toBe(false);
    });

    it('should show + Character, + Campaign, + Encounter, and + Item in dropdown when open', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isDropdownOpen.set(true);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const items = compiled.querySelectorAll('.nav-dropdown-item');
      const texts = Array.from(items).map(el => el.textContent?.trim());
      expect(texts).toContain('+ Character');
      expect(texts).toContain('+ Campaign');
      expect(texts).toContain('+ Encounter');
      expect(texts).toContain('+ Item');
    });

    it('should not render the create menu at all when logged out, so + Item needs no separate gate', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(false);
      fixture.detectChanges();
      component.isDropdownOpen.set(true);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.nav-dropdown')).toBeFalsy();
    });

    it('should render plus button when logged in', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const plusButton = compiled.querySelector('.nav-create-btn');
      expect(plusButton).toBeTruthy();
    });

    it('should not render plus button when logged out', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(false);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const plusButton = compiled.querySelector('.nav-create-btn');
      expect(plusButton).toBeFalsy();
    });

    it('should show dropdown menu when open', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isDropdownOpen.set(true);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const dropdown = compiled.querySelector('.nav-dropdown');
      expect(dropdown).toBeTruthy();
    });

    it('should close dropdown when clicking outside', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isDropdownOpen.set(true);
      fixture.detectChanges();

      // Click outside the dropdown
      const outsideElement = fixture.nativeElement.querySelector('.nav-logo');
      outsideElement.click();
      fixture.detectChanges();

      expect(component.isDropdownOpen()).toBe(false);
    });

    it('should close dropdown when Escape key is pressed', () => {
      component.isDropdownOpen.set(true);
      const event = new KeyboardEvent('keydown', { key: 'Escape' });
      press(event);
      expect(component.isDropdownOpen()).toBe(false);
    });

    it('should return focus to the create button when the dropdown closes via Escape', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isDropdownOpen.set(true);
      fixture.detectChanges();

      press(new KeyboardEvent('keydown', { key: 'Escape' }));

      const createBtn = fixture.nativeElement.querySelector('.nav-create-btn');
      expect(document.activeElement).toBe(createBtn);
    });
  });

  describe('one rule for Escape', () => {
    const escape = () => new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });

    it('marks the key as used only when it closes something', () => {
      const unused = escape();
      press(unused);
      component.isDropdownOpen.set(true);
      const used = escape();
      press(used);

      expect([unused.defaultPrevented, used.defaultPrevented]).toEqual([false, true]);
    });

    it('leaves an Escape that something else has used', () => {
      component.isDropdownOpen.set(true);
      const event = escape();
      event.preventDefault();

      press(event);

      expect(component.isDropdownOpen()).toBe(true);
    });
  });

  it('leaves an Escape to what was opened after one of its menus', () => {
    component.isDropdownOpen.set(true);
    fixture.detectChanges();
    const later = vi.fn();
    const remove = TestBed.inject(EscapeStack).add(later);
    const escape = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    escape();
    expect(later).toHaveBeenCalledOnce();
    expect(component.isDropdownOpen()).toBe(true);

    remove();
    escape();
    expect(component.isDropdownOpen()).toBe(false);
  });

  describe('mobile menu', () => {
    it('should start with mobile menu closed', () => {
      expect(component.isMobileMenuOpen()).toBe(false);
    });

    it('should toggle mobile menu', () => {
      component.toggleMobileMenu();
      expect(component.isMobileMenuOpen()).toBe(true);
      component.toggleMobileMenu();
      expect(component.isMobileMenuOpen()).toBe(false);
    });

    it('should close mobile menu when closeMobileMenu is called', () => {
      component.isMobileMenuOpen.set(true);
      component.closeMobileMenu();
      expect(component.isMobileMenuOpen()).toBe(false);
    });

    it('should render mobile menu items when open and logged in', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isMobileMenuOpen.set(true);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const items = compiled.querySelectorAll('.nav-mobile-item');
      const texts = Array.from(items).map(el => el.textContent?.trim());
      expect(texts).toContain('Reference');
      expect(texts).toContain('GM Screen');
      expect(texts).toContain('+ Character');
      expect(texts).toContain('+ Campaign');
      expect(texts).toContain('+ Encounter');
      expect(texts).toContain('+ Item');
      expect(texts).toContain('Profile');
      expect(texts).toContain('Logout');
    });

    it('should render mobile menu items when open and logged out', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(false);
      fixture.detectChanges();
      component.isMobileMenuOpen.set(true);
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const items = compiled.querySelectorAll('.nav-mobile-item');
      const texts = Array.from(items).map(el => el.textContent?.trim());
      expect(texts).toContain('Reference');
      expect(texts).toContain('GM Screen');
      expect(texts).toContain('Sign In');
    });

    it('should close mobile menu on Escape key', () => {
      component.isMobileMenuOpen.set(true);
      press(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(component.isMobileMenuOpen()).toBe(false);
    });

    it('should return focus to the burger button when the mobile menu closes via Escape', () => {
      fixture.detectChanges();
      component.isMobileMenuOpen.set(true);
      fixture.detectChanges();

      press(new KeyboardEvent('keydown', { key: 'Escape' }));

      const burgerBtn = fixture.nativeElement.querySelector('.nav-burger');
      expect(document.activeElement).toBe(burgerBtn);
    });

    it('should close mobile menu when onCreateCharacter is called', () => {
      vi.spyOn(router, 'navigate');
      component.isMobileMenuOpen.set(true);
      component.onCreateCharacter();
      expect(component.isMobileMenuOpen()).toBe(false);
    });

    it('should close mobile menu when onCreateCampaign is called', () => {
      vi.spyOn(router, 'navigate');
      component.isMobileMenuOpen.set(true);
      component.onCreateCampaign();
      expect(component.isMobileMenuOpen()).toBe(false);
    });

    it('should close mobile menu when onCreateEncounter is called', () => {
      vi.spyOn(router, 'navigate');
      component.isMobileMenuOpen.set(true);
      component.onCreateEncounter();
      expect(component.isMobileMenuOpen()).toBe(false);
    });

    it('should close mobile menu when onCreateItem is called', () => {
      vi.spyOn(router, 'navigate');
      component.isMobileMenuOpen.set(true);
      component.onCreateItem();
      expect(component.isMobileMenuOpen()).toBe(false);
    });
  });

  describe('scroll state', () => {
    afterEach(() => {
      window.scrollY = 0;
    });

    function scrollTo(y: number): void {
      window.scrollY = y;
      window.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
    }

    it('starts unscrolled', () => {
      fixture.detectChanges();
      expect(component.isScrolled()).toBe(false);
    });

    it('goes opaque once the page moves past the threshold', () => {
      fixture.detectChanges();
      scrollTo(50);
      expect(component.isScrolled()).toBe(true);
      expect(fixture.nativeElement.querySelector('.nav').classList).toContain('scrolled');
    });

    it('comes back when the page returns to the top', () => {
      fixture.detectChanges();
      scrollTo(50);
      scrollTo(0);
      expect(component.isScrolled()).toBe(false);
    });

    /**
     * The listener is on `window`, which no host binding reaches, so it is the one thing on this
     * component that has to be torn down by hand. Without this the closure pins the instance.
     */
    it('stops listening once destroyed', () => {
      fixture.detectChanges();
      const remove = vi.spyOn(window, 'removeEventListener');

      fixture.destroy();

      expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function));
    });

    it('does not react to scrolls after destruction', () => {
      fixture.detectChanges();
      fixture.destroy();

      window.scrollY = 500;
      window.dispatchEvent(new Event('scroll'));

      expect(component.isScrolled()).toBe(false);
    });
  });
});
