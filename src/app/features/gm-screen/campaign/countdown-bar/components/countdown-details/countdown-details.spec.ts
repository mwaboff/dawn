import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { CountdownResponse } from '../../../../../../shared/models/countdown-api.model';
import { CountdownDetails } from './countdown-details';

function countdown(overrides: Partial<CountdownResponse> = {}): CountdownResponse {
  return {
    id: 1,
    campaignId: 7,
    name: 'The ritual completes',
    type: 'CONSEQUENCE',
    loopBehavior: 'NONE',
    startingValue: 8,
    currentValue: 8,
    displayOrder: 0,
    createdAt: '',
    lastModifiedAt: '',
    ...overrides,
  };
}

describe('CountdownDetails', () => {
  let fixture: ComponentFixture<CountdownDetails>;

  function setUp(value: CountdownResponse): void {
    fixture = TestBed.createComponent(CountdownDetails);
    fixture.componentRef.setInput('countdown', value);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [CountdownDetails] });
  });

  const text = (selector: string) => fixture.nativeElement.querySelector(selector)?.textContent.trim();
  const button = (label: string): HTMLButtonElement =>
    Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.details__actions button'))
      .find(({ textContent }) => textContent?.trim() === label)!;

  /** What the details ask for when a button is pressed. */
  function press(label: string): number[] {
    const values: number[] = [];
    fixture.componentInstance.changed.subscribe(value => values.push(value));
    button(label).click();
    return values;
  }

  it('says how much is left', () => {
    setUp(countdown({ currentValue: 5 }));
    expect(text('.details__left')).toBe('5 of 8 left');
  });

  it('draws one segment per starting value', () => {
    setUp(countdown({ startingValue: 6, currentValue: 6 }));
    expect(fixture.nativeElement.querySelectorAll('.details__segment').length).toBe(6);
  });

  it('fills only the remaining segments', () => {
    setUp(countdown({ startingValue: 6, currentValue: 2 }));
    expect(fixture.nativeElement.querySelectorAll('.details__segment--filled').length).toBe(2);
  });

  it('shows the trigger line for the countdown type', () => {
    setUp(countdown({ type: 'LONG_TERM' }));
    expect(text('.details__rule')).toContain('long rest');
  });

  it.each([
    { type: 'PROGRESS' as const, lines: ['3 on a critical success', '2 on a success with Hope', '1 on a success with Fear', '0 on a failure'] },
    { type: 'CONSEQUENCE' as const, lines: ['3 on a failure with Fear', '2 on a failure with Hope', '1 on a success with Fear', '0 on a success with Hope or a critical success'] },
  ])('says how far a $type countdown ticks on each roll', ({ type, lines }) => {
    setUp(countdown({ type }));
    expect(text('.details__rule').split('\n').slice(1)).toEqual(lines);
  });

  it('says nothing about looping for a countdown that does not', () => {
    setUp(countdown({ loopBehavior: 'NONE' }));
    expect(fixture.nativeElement.querySelector('.details__loop')).toBeNull();
  });

  it('says how a looping countdown loops', () => {
    setUp(countdown({ loopBehavior: 'LOOP_INCREASING' }));
    expect(text('.details__loop')).toContain('+1');
  });

  it.each([
    ['Tick 1', -1],
    ['Put 1 back', 1],
    ['Restart at 8', 8],
  ])('asks for the right change on "%s"', (label, value) => {
    setUp(countdown({ currentValue: 5 }));
    expect(press(label)).toEqual([value]);
  });

  it.each([
    { label: 'Tick 1', currentValue: 0 },
    { label: 'Put 1 back', currentValue: 8 },
    { label: 'Restart at 8', currentValue: 8 },
  ])('shows that "$label" does nothing at $currentValue', ({ label, currentValue }) => {
    setUp(countdown({ currentValue }));

    expect(button(label).getAttribute('aria-disabled')).toBe('true');
  });

  it('says that the effect of a countdown at zero happens', () => {
    setUp(countdown({ currentValue: 0 }));
    expect(text('.gm-panel__callout')).toBe('Its effect happens now.');
  });

  it('says when a decreasing countdown has run out of loops, and has nothing to restart', () => {
    setUp(countdown({ startingValue: 0, currentValue: 0, loopBehavior: 'LOOP_DECREASING' }));
    expect(text('.gm-panel__callout')).toContain('Run out');
    expect(button('Restart at 0')).toBeUndefined();
  });

  it('says that the value is not saved, and offers another try', () => {
    setUp(countdown());
    fixture.componentRef.setInput('failure', 'save');
    fixture.detectChanges();
    let retries = 0;
    fixture.componentInstance.retry.subscribe(() => retries++);

    const problem: HTMLElement = fixture.nativeElement.querySelector('app-save-problem');
    problem.querySelector('button')?.click();

    expect(problem.textContent).toContain('Not saved.');
    expect(problem.querySelector('button')?.getAttribute('aria-label')).toBe('Try again to save The ritual completes');
    expect(retries).toBe(1);
  });

  it('says that the countdown is not deleted', () => {
    setUp(countdown());
    fixture.componentRef.setInput('failure', 'delete');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-save-problem').textContent).toContain('Not deleted.');
  });

  it('renders the note when one is set', () => {
    setUp(countdown({ note: 'The gate opens' }));
    expect(text('.details__note')).toBe('At zero: The gate opens');
  });
});
