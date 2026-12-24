import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { App } from './app';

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

  it('should render navigation', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const navLogo = compiled.querySelector('.nav-logo');
    expect(navLogo).toBeTruthy();
    expect(navLogo?.textContent).toContain('Oh Sheet');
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
