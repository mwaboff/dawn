import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { Navbar } from './navbar';
import { AuthService } from '../../core/services/auth.service';
import { UnsavedChanges } from '../../shared/services/unsaved-changes.service';
import { CampaignResponse } from '../../shared/models/campaign-api.model';

describe('Navbar', () => {
  let component: Navbar;
  let fixture: ComponentFixture<Navbar>;
  let authService: AuthService;
  let httpMock: HttpTestingController;
  let router: Router;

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
    @Component({ template: '' })
    class Page {}
    @Component({ imports: [RouterOutlet], template: '<router-outlet />' })
    class Shell {}
    let answer: boolean;
    const guard = vi.fn((): boolean | Promise<boolean> => answer);
    const asksBeforeLeaving = { path: 'edit', component: Page, canDeactivate: [guard] };

    beforeEach(async () => {
      answer = true;
      guard.mockClear();
      router.resetConfig([{ path: '', pathMatch: 'full', component: Page }, asksBeforeLeaving, { path: 'choose-username', component: Page }]);
      TestBed.createComponent(Shell);
      await router.navigateByUrl('/edit');
    });
    const signOut = () => vi.spyOn(authService, 'logout').mockImplementation(() => {
      addressAtSignOut = router.url;
      return of(void 0);
    });
    let addressAtSignOut = '';

    it('ends the session once the page has been left', async () => {
      const logout = signOut();
      component.isUserMenuOpen.set(true);

      await component.onLogout();

      expect(guard).toHaveBeenCalledTimes(1);
      expect(logout).toHaveBeenCalledTimes(1);
      expect(addressAtSignOut).toBe('/');
      expect(component.isUserMenuOpen()).toBe(false);
    });

    it('keeps the session and the page when the user stays', async () => {
      answer = false;
      const logout = signOut();

      await component.onLogout();

      expect(logout).not.toHaveBeenCalled();
      expect(router.url).toBe('/edit');
    });

    it('keeps the session when the user goes somewhere else instead of answering', async () => {
      guard.mockReturnValueOnce(new Promise(() => undefined));
      const logout = signOut();

      const signingOut = component.onLogout();
      await vi.waitFor(() => expect(guard).toHaveBeenCalled());
      await router.navigateByUrl('/choose-username');
      await signingOut;

      expect(logout).not.toHaveBeenCalled();
    });

    describe('while changes are being saved', () => {
      let isSaving: boolean;
      let unsaved: string;
      const giveUp = vi.fn(() => (unsaved = ''));
      const page = () => fixture.nativeElement as HTMLElement;
      const press = (text: string) => {
        [...page().querySelectorAll('button')].find(button => button.textContent?.trim() === text)!.click();
        fixture.detectChanges();
      };
      const logOut = () => {
        page().querySelector<HTMLButtonElement>('.nav-user-btn')!.click();
        fixture.detectChanges();
        press('Logout');
      };
      const wait = async (ms: number) => {
        await vi.advanceTimersByTimeAsync(ms);
        fixture.detectChanges();
      };

      beforeEach(() => {
        vi.useFakeTimers();
        isSaving = true;
        unsaved = 'Fear 5';
        giveUp.mockClear();
        TestBed.runInInjectionContext(() => TestBed.inject(UnsavedChanges).watch({
          isSaving: () => isSaving, unsavedText: () => unsaved, giveUp,
        }));
        vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
        fixture.detectChanges();
      });

      afterEach(() => vi.useRealTimers());

      it('stays on the page and says so, then signs out', async () => {
        const logout = signOut();
        logOut();
        await wait(1000);
        expect(page().querySelector('.nav-user-menu')?.textContent).toContain('Saving…');
        expect(router.url).toBe('/edit');

        isSaving = false;
        unsaved = '';
        await wait(100);

        expect(logout).toHaveBeenCalledTimes(1);
        expect(page().querySelector('app-confirm-dialog')).toBeNull();
        expect(page().querySelector('.nav-user-menu')).toBeNull();
      });

      it('signs out once after two clicks', async () => {
        const logout = signOut();
        logOut();
        press('Saving…');
        isSaving = false;
        unsaved = '';
        await wait(100);

        expect(logout).toHaveBeenCalledTimes(1);
      });

      it('asks when no answer comes, and stays signed in on "Stay"', async () => {
        const logout = signOut();
        logOut();
        await wait(5100);
        expect(page().querySelector('app-confirm-dialog')?.textContent)
          .toContain('These changes are not saved and will be lost: Fear 5.');

        press('Stay');
        await wait(0);

        expect(page().querySelector('app-confirm-dialog')).toBeNull();
        expect(logout).not.toHaveBeenCalled();
        expect(giveUp).not.toHaveBeenCalled();
        expect(router.url).toBe('/edit');
      });

      it('gives the changes up and signs out on "Leave", without asking again', async () => {
        const logout = signOut();
        logOut();
        await wait(5100);

        press('Leave');
        await wait(0);

        expect(giveUp).toHaveBeenCalledTimes(1);
        expect(logout).toHaveBeenCalledTimes(1);
      });

      it('takes the question back when the answer comes after all', async () => {
        const logout = signOut();
        logOut();
        await wait(5100);

        isSaving = false;
        unsaved = '';
        await wait(100);

        expect(page().querySelector('app-confirm-dialog')).toBeNull();
        expect(logout).toHaveBeenCalledTimes(1);
      });

      it('also waits for a change made while the page was being left', async () => {
        const logout = signOut();
        isSaving = false;
        unsaved = '';
        guard.mockImplementationOnce(() => {
          isSaving = true;
          return true;
        });
        logOut();
        await wait(1000);
        expect(router.url).toBe('/');
        expect(logout).not.toHaveBeenCalled();

        isSaving = false;
        await wait(50);
        expect(logout).toHaveBeenCalledTimes(1);
      });
    });

    it('asks about a change that was lost while the page was being left', async () => {
      guard.mockImplementationOnce(() => {
        TestBed.inject(UnsavedChanges).addLost('Hazel (HP)');
        return true;
      });
      const logout = signOut();

      const signingOut = component.onLogout();
      await vi.waitFor(() => expect(component.signOut.unsavedText()).toBe('Hazel (HP)'));
      expect(logout).not.toHaveBeenCalled();

      component.signOut.answer(false);
      await signingOut;
      expect(logout).not.toHaveBeenCalled();
    });

    it('ends the session on the start page', async () => {
      await router.navigateByUrl('/');
      const logout = signOut();

      await component.onLogout();

      expect(logout).toHaveBeenCalledTimes(1);
    });

    it('ends the session of a user who has no username yet, whom the start page sends back', async () => {
      router.resetConfig([
        { path: '', pathMatch: 'full', canActivate: [() => router.createUrlTree(['/choose-username'])], component: Page },
        { path: 'choose-username', component: Page },
      ]);
      await router.navigateByUrl('/choose-username');
      vi.spyOn(authService, 'needsUsername').mockReturnValue(true);
      const logout = signOut();

      await component.onLogout();

      expect(logout).toHaveBeenCalledTimes(1);
    });

    it('ends the session when the start page cannot be loaded', async () => {
      vi.spyOn(router, 'navigate').mockRejectedValueOnce(new Error('No such file')).mockResolvedValue(true);
      const logout = signOut();

      await component.onLogout();

      expect(logout).toHaveBeenCalledTimes(1);
    });

    it('can be tried again after nothing worked, not even the start page', async () => {
      vi.spyOn(router, 'navigate').mockRejectedValue(new Error('No such file'));
      vi.spyOn(authService, 'logout').mockReturnValue(throwError(() => new Error('No connection')));
      vi.spyOn(console, 'error').mockReturnValue(undefined);

      await component.onLogout().catch(() => undefined);

      expect(component.signOut.isUnderway()).toBe(false);
    });

    it('logs the error and shows the start page when signing out fails', async () => {
      const error = new Error('Logout failed');
      vi.spyOn(authService, 'logout').mockReturnValue(throwError(() => error));
      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue(undefined);

      await component.onLogout();

      expect(consoleSpy).toHaveBeenCalledWith('Logout failed:', error);
      expect(router.url).toBe('/');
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

    it('should close user menu on Escape key', () => {
      component.isUserMenuOpen.set(true);
      component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(component.isUserMenuOpen()).toBe(false);
    });

    it('should stay open on an Escape that something else on the page has used', () => {
      component.isUserMenuOpen.set(true);
      const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      escape.preventDefault();
      component.onKeydown(escape);

      expect(component.isUserMenuOpen()).toBe(true);
    });

    it('should return focus to the user button when the user menu closes via Escape', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isUserMenuOpen.set(true);
      fixture.detectChanges();

      component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));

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

      component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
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
      component.onKeydown(event);
      expect(component.isDropdownOpen()).toBe(false);
    });

    it('should return focus to the create button when the dropdown closes via Escape', () => {
      vi.spyOn(authService, 'isLoggedIn').mockReturnValue(true);
      fixture.detectChanges();
      component.isDropdownOpen.set(true);
      fixture.detectChanges();

      component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));

      const createBtn = fixture.nativeElement.querySelector('.nav-create-btn');
      expect(document.activeElement).toBe(createBtn);
    });
  });

  describe('one rule for Escape', () => {
    const escape = () => new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });

    it('marks the key as used only when it closes something', () => {
      const unused = escape();
      component.onKeydown(unused);
      component.isDropdownOpen.set(true);
      const used = escape();
      component.onKeydown(used);

      expect([unused.defaultPrevented, used.defaultPrevented]).toEqual([false, true]);
    });

    it('leaves an Escape that something else has used', () => {
      component.isDropdownOpen.set(true);
      const event = escape();
      event.preventDefault();

      component.onKeydown(event);

      expect(component.isDropdownOpen()).toBe(true);
    });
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
      component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(component.isMobileMenuOpen()).toBe(false);
    });

    it('should return focus to the burger button when the mobile menu closes via Escape', () => {
      fixture.detectChanges();
      component.isMobileMenuOpen.set(true);
      fixture.detectChanges();

      component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));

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
