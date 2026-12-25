import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LandingClosing } from './landing-closing';

describe('LandingClosing', () => {
  function setup(): HTMLElement {
    TestBed.configureTestingModule({ imports: [LandingClosing], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(LandingClosing);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('labels the closing section with its heading', () => {
    const el = setup();
    const labelledBy = el.querySelector('section')?.getAttribute('aria-labelledby');
    expect(el.querySelector(`h2#${labelledBy}`)?.textContent?.trim()).toBeTruthy();
  });

  it('renders the calls to action', () => {
    expect(setup().querySelector('app-landing-cta-links')).toBeTruthy();
  });
});
