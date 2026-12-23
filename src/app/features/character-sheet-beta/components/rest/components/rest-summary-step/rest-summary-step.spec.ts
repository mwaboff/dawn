import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { RestSummaryStep } from './rest-summary-step';
import { RestOutcome, RestSummaryLine } from '../../models/rest.model';

function outcome(summary: RestSummaryLine[], stillActive: string[] = []): RestOutcome {
  return {
    restType: 'short',
    summary,
    stillActive,
    unchanged: summary.length === 0,
    nextState: {} as RestOutcome['nextState'],
    changes: {} as RestOutcome['changes'],
    previous: {} as RestOutcome['previous'],
    companionChanges: [],
    cardUpdate: {},
  };
}

const CLEARED: RestSummaryLine = {
  moveKey: 'k1',
  title: 'Tend to Wounds',
  detail: 'rolled 3 + tier 2 = 5, cleared all 4 of your marked HP',
  noChange: false,
};

describe('RestSummaryStep', () => {
  let fixture: ComponentFixture<RestSummaryStep>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RestSummaryStep] }).compileComponents();
    fixture = TestBed.createComponent(RestSummaryStep);
    fixture.componentRef.setInput('outcome', outcome([CLEARED], ['Lantern Wall']));
    fixture.detectChanges();
  });

  it('should list what the rest changed and what is still switched on', () => {
    const text = fixture.nativeElement.querySelector('app-break-summary').textContent;

    expect(text).toContain('Tend to Wounds');
    expect(text).toContain('Still switched on: Lantern Wall');
  });

  it('should mark itself as the third step', () => {
    expect(fixture.nativeElement.querySelector('.rest-step__heading').textContent).toContain('Step 3 of 3');
  });

  it('should explain an empty rest rather than showing a bare list', () => {
    fixture.componentRef.setInput('outcome', outcome([]));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('You rested and took no downtime moves.');
  });

  it('should always remind the player about loadout swaps', () => {
    expect(fixture.nativeElement.querySelector('.rest-step__note')).not.toBeNull();
  });
});
