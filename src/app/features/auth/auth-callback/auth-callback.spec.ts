import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SignInReturn } from '../../../core/services/sign-in-return.service';
import { AuthCallback } from './auth-callback';

describe('AuthCallback', () => {
  it('should create', () => {
    TestBed.configureTestingModule({
      imports: [AuthCallback],
      providers: [provideHttpClient(), provideRouter([])]
    });

    const fixture = TestBed.createComponent(AuthCallback);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should display completing message', () => {
    TestBed.configureTestingModule({
      imports: [AuthCallback],
      providers: [provideHttpClient(), provideRouter([])]
    });

    const fixture = TestBed.createComponent(AuthCallback);
    fixture.detectChanges();

    const el = fixture.nativeElement.querySelector('.callback-message');
    expect(el).toBeTruthy();
    expect(el.textContent).toContain('Completing sign-in');
  });

  describe('without the window that opened it', () => {
    const returnTo = '/reference?q=axe';

    async function open(search: string) {
      history.replaceState(null, '', '/auth/callback' + search);
      TestBed.configureTestingModule({ imports: [AuthCallback], providers: [provideHttpClient(), provideRouter([])] });
      const router = TestBed.inject(Router);
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      TestBed.inject(SignInReturn).keep(returnTo);
      await TestBed.createComponent(AuthCallback).whenStable();
      return { navigate, navigateByUrl };
    }

    afterEach(() => {
      sessionStorage.clear();
      history.replaceState(null, '', '/');
    });

    it('goes back to the page that asked for signing in', async () => {
      const { navigateByUrl } = await open('');
      expect(navigateByUrl).toHaveBeenCalledWith(returnTo, { replaceUrl: true, state: { isBackFromSignIn: true } });
    });

    it('takes the address along to the username page', async () => {
      const { navigate } = await open('?needsUsername=true');
      expect(navigate).toHaveBeenCalledWith(['/choose-username'], { queryParams: { returnTo }, replaceUrl: true });
    });

    it('takes the address along when signing in has to be tried again', async () => {
      const { navigate } = await open('?error=denied');
      expect(navigate).toHaveBeenCalledWith(['/auth'], { queryParams: { error: 'denied', returnTo } });
    });
  });
});
