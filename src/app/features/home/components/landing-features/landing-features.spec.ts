import { TestBed } from '@angular/core/testing';
import { LandingFeatures } from './landing-features';
import { LANDING_FEATURES } from '../../landing.model';

describe('LandingFeatures', () => {
  function setup(): HTMLElement {
    TestBed.configureTestingModule({ imports: [LandingFeatures] });
    const fixture = TestBed.createComponent(LandingFeatures);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders one item per feature', () => {
    expect(setup().querySelectorAll('li.feature').length).toBe(LANDING_FEATURES.length);
  });

  it('renders each feature title', () => {
    const titles = Array.from(setup().querySelectorAll('.feature__title')).map(t => t.textContent?.trim());
    expect(titles).toEqual(LANDING_FEATURES.map(f => f.title));
  });

  it('renders each feature description', () => {
    const descriptions = Array.from(setup().querySelectorAll('.feature__description')).map(d => d.textContent?.trim());
    expect(descriptions).toEqual(LANDING_FEATURES.map(f => f.description));
  });
});
