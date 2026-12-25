import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/services/auth.service';
import { Auth } from './auth';

describe('Auth', () => {
  let component: Auth;
  let fixture: ComponentFixture<Auth>;
  let httpMock: HttpTestingController;

  function setup(queryParams: Record<string, string> = {}) {
    TestBed.configureTestingModule({
      imports: [Auth],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: (key: string) => queryParams[key] || null
              }
            }
          }
        }
      ]
    });

    fixture = TestBed.createComponent(Auth);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    setup();
    expect(component).toBeTruthy();
  });

  it('should display error from query param', () => {
    setup({ error: 'auth_failed' });
    expect(component.authError()).toBe('Sign-in failed. Please try again.');

    const errorEl = fixture.nativeElement.querySelector('[role="alert"]');
    expect(errorEl).toBeTruthy();
    expect(errorEl.textContent).toContain('Sign-in failed');
  });

  it('should not display error without query param', () => {
    setup();
    expect(component.authError()).toBeNull();

    const errorEl = fixture.nativeElement.querySelector('[role="alert"]');
    expect(errorEl).toBeFalsy();
  });

  it('should render Google sign-in button', () => {
    setup();
    const btn = fixture.nativeElement.querySelector('.google-btn');
    expect(btn).toBeTruthy();
    expect(btn.textContent).toContain('Google');
  });

  it('should not render login or signup forms', () => {
    setup();
    const forms = fixture.nativeElement.querySelectorAll('form');
    expect(forms.length).toBe(0);

    const tabs = fixture.nativeElement.querySelectorAll('.auth-tab');
    expect(tabs.length).toBe(0);
  });

  it('should render dev login section in dev mode', () => {
    setup();
    expect(component.isDev).toBe(true);

    const devSection = fixture.nativeElement.querySelector('.dev-login-section');
    expect(devSection).toBeTruthy();
  });

  it('should handle dev login success', () => {
    setup();
    const navigateSpy = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    component.onDevLogin();
    expect(component.isLoading()).toBe(true);

    const req = httpMock.expectOne('http://localhost:8080/api/auth/dev-login');
    req.flush({
      id: 1,
      username: 'testuser',
      role: 'USER',
      email: 'test@example.com',
      createdAt: '2026-01-01T00:00:00',
      lastModifiedAt: '2026-01-01T00:00:00',
      usernameChosen: true
    });

    expect(component.isLoading()).toBe(false);
    expect(navigateSpy).toHaveBeenCalledWith('/', { replaceUrl: true, state: { isBackFromSignIn: true } });
  });

  it('should navigate to choose-username when dev login returns usernameChosen false', () => {
    setup();
    const navigateSpy = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.onDevLogin();

    const req = httpMock.expectOne('http://localhost:8080/api/auth/dev-login');
    req.flush({
      id: 1,
      username: 'tmp_user',
      role: 'USER',
      email: 'test@example.com',
      createdAt: '2026-01-01T00:00:00',
      lastModifiedAt: '2026-01-01T00:00:00',
      usernameChosen: false
    });

    expect(navigateSpy).toHaveBeenCalledWith(['/choose-username'], { queryParams: { returnTo: null }, replaceUrl: true });
  });

  it('should display error on dev login failure', () => {
    setup();

    component.onDevLogin();

    const req = httpMock.expectOne('http://localhost:8080/api/auth/dev-login');
    req.flush(null, { status: 500, statusText: 'Server Error' });

    expect(component.isLoading()).toBe(false);
    expect(component.authError()).toBe('Dev login failed.');
  });

  it('should disable Google button while loading', () => {
    setup();
    component.isLoading.set(true);
    fixture.detectChanges();

    const btn = fixture.nativeElement.querySelector('.google-btn');
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toContain('Signing in');
  });

  describe('coming from a page that asked for it', () => {
    const returnTo = '/reference?type=WEAPON&q=axe';
    const user = {
      id: 1,
      username: 'testuser',
      role: 'USER',
      email: 'test@example.com',
      createdAt: '2026-01-01T00:00:00',
      lastModifiedAt: '2026-01-01T00:00:00',
      usernameChosen: true,
    };

    function open(address: string) {
      setup({ returnTo: address });
      const router = TestBed.inject(Router);
      return {
        navigate: vi.spyOn(router, 'navigate').mockResolvedValue(true),
        navigateByUrl: vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true),
      };
    }

    async function signInWithGoogle(usernameChosen: boolean) {
      vi.spyOn(TestBed.inject(AuthService), 'loginWithGoogle').mockResolvedValue({});
      component.onGoogleLogin();
      await new Promise(resolve => setTimeout(resolve));
      httpMock.expectOne('http://localhost:8080/api/auth/me').flush({ ...user, usernameChosen });
    }

    afterEach(() => sessionStorage.clear());

    it('goes back there after Dev Login', () => {
      const { navigateByUrl } = open(returnTo);
      component.onDevLogin();
      httpMock.expectOne('http://localhost:8080/api/auth/dev-login').flush(user);
      expect(navigateByUrl).toHaveBeenCalledWith(returnTo, { replaceUrl: true, state: { isBackFromSignIn: true } });
    });

    it('goes back there after signing in with Google', async () => {
      const { navigateByUrl } = open(returnTo);
      await signInWithGoogle(true);
      expect(navigateByUrl).toHaveBeenCalledWith(returnTo, { replaceUrl: true, state: { isBackFromSignIn: true } });
    });

    it('takes the address along to the username page', async () => {
      const { navigate } = open(returnTo);
      await signInWithGoogle(false);
      expect(navigate).toHaveBeenCalledWith(['/choose-username'], { queryParams: { returnTo }, replaceUrl: true });
    });

    it.each([
      ['answers', () => Promise.resolve({ error: 'denied' })],
      ['is closed', () => Promise.reject(new Error('Popup closed'))],
    ])('keeps the address only until the Google window %s', async (_, answer) => {
      open(returnTo);
      const signIn = vi.spyOn(TestBed.inject(AuthService), 'loginWithGoogle').mockImplementation(() => {
        expect(sessionStorage.length).toBe(1);
        return answer();
      });

      component.onGoogleLogin();
      await new Promise(resolve => setTimeout(resolve));

      expect(signIn).toHaveBeenCalledOnce();
      expect(sessionStorage.length).toBe(0);
      expect(component.isLoading()).toBe(false);
    });

    it('goes home instead of to another site', () => {
      const { navigateByUrl } = open('//evil.example');
      component.onDevLogin();
      httpMock.expectOne('http://localhost:8080/api/auth/dev-login').flush(user);
      expect(navigateByUrl).toHaveBeenCalledWith('/', { replaceUrl: true, state: { isBackFromSignIn: true } });
    });

    it('goes on at once when the visitor is signed in already', () => {
      TestBed.configureTestingModule({
        providers: [{ provide: AuthService, useValue: { isLoggedIn: () => true } }],
      });
      const leave = vi.spyOn(Router.prototype, 'navigateByUrl').mockResolvedValue(true);
      setup({ returnTo });
      expect(leave).toHaveBeenCalledWith(returnTo, { replaceUrl: true, state: { isBackFromSignIn: true } });
      leave.mockRestore();
    });
  });
});
