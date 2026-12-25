import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LandingCta } from './landing-cta';
import { LANDING_CTA } from '../../landing.model';

describe('LandingCta', () => {
  function setup(): HTMLAnchorElement[] {
    TestBed.configureTestingModule({ imports: [LandingCta], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(LandingCta);
    fixture.detectChanges();
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a'));
  }

  it('renders a single link', () => {
    expect(setup().length).toBe(1);
  });

  it('points the link at the sign-in page', () => {
    expect(setup()[0].getAttribute('href')).toBe('/auth');
  });

  it('labels the link', () => {
    expect(setup()[0].textContent?.trim()).toBe(LANDING_CTA.label);
  });

  it('styles the link as the primary button', () => {
    expect(setup()[0].classList.contains('btn--primary')).toBe(true);
  });
});
