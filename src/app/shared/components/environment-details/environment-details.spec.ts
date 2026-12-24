import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';

import { CardData } from '../daggerheart-card/daggerheart-card.model';
import { EnvironmentDetails } from './environment-details';

function linesFor(overrides: Partial<CardData> = {}): string[] {
  const fixture = TestBed.createComponent(EnvironmentDetails);
  fixture.componentRef.setInput('card', { id: 7, name: 'Sunken Mill', description: 'A mill below the waterline.', cardType: 'environment', ...overrides });
  fixture.detectChanges();
  return [...fixture.nativeElement.querySelectorAll('p')].map(line => line.textContent.trim());
}

describe('EnvironmentDetails', () => {
  it('shows only the description when that is all there is', () => {
    expect(linesFor()).toEqual(['A mill below the waterline.']);
  });

  it('shows the features first, then impulses and potential adversaries', () => {
    expect(linesFor({
      features: [{ name: 'Rising Water', description: 'The room floods.', subtitle: 'Action' }],
      metadata: { impulses: 'Drown the light', potentialAdversaries: 'Reed Imps' },
    })).toEqual([
      'Rising WaterAction', 'The room floods.', 'Impulses: Drown the light', 'Potential adversaries: Reed Imps', 'A mill below the waterline.',
    ]);
  });
});
