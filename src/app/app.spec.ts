import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { App } from './app';
import { AuthService } from './core/services/auth.service';
import { SignOut } from './core/services/sign-out.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should ask who is signed in when the browser brings the page back from its memory', () => {
    TestBed.createComponent(App);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (TestBed.inject(AuthService) as any)['currentUser'].set({ id: 1 });

    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));

    TestBed.inject(HttpTestingController).expectOne(request => request.url.endsWith('/auth/me')).flush({ id: 1 });
    expect(document.body.style.opacity).toBe('');
  });

  it('should render navigation', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const navLogo = compiled.querySelector('.nav-logo');
    expect(navLogo).toBeTruthy();
    expect(navLogo?.textContent).toContain('Oh Sheet');
  });

  it('takes no clicks while the user is signing out', async () => {
    const fixture = TestBed.createComponent(App);
    TestBed.inject(SignOut).isUnderway.set(true);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('main')?.inert).toBe(true);
    expect(page.querySelector<HTMLElement>('app-footer')?.inert).toBe(true);
  });

  it('hides the page once the user is signed out, until the start page is there', async () => {
    const fixture = TestBed.createComponent(App);
    const signOut = TestBed.inject(SignOut);
    const main = (fixture.nativeElement as HTMLElement).querySelector('main')!;
    signOut.isUnderway.set(true);
    await fixture.whenStable();
    expect(main.style.visibility).toBe('');

    signOut.isSignedOut.set(true);
    await fixture.whenStable();
    expect(main.style.visibility).toBe('hidden');

    signOut.isSignedOut.set(false);
    await fixture.whenStable();
    expect(main.style.visibility).toBe('');
  });

  it('skips to the content without following the link, which would open the home page', () => {
    const page = TestBed.createComponent(App).nativeElement as HTMLElement;
    document.body.appendChild(page);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });

    page.querySelector('.skip-link')?.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('main-content');
    page.remove();
  });
});
