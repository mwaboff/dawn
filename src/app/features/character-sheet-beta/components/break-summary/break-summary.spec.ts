import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { BreakSummary } from './break-summary';

describe('BreakSummary', () => {
  let fixture: ComponentFixture<BreakSummary>;

  beforeEach(() => {
    fixture = TestBed.createComponent(BreakSummary);
    fixture.componentRef.setInput('lines', [
      { title: 'Lantern Wall', detail: 'effect ends, can be used again' },
      { title: 'Mend a Net', detail: 'nothing on the sheet changed', noChange: true },
    ]);
    fixture.componentRef.setInput('stillActive', []);
    fixture.detectChanges();
  });

  const lines = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.break-summary__line'));

  it('shows a row for each line, with its title and detail', () => {
    expect(lines()).toHaveLength(2);
    expect(lines()[0].textContent).toContain('Lantern Wall');
    expect(lines()[0].textContent).toContain('effect ends, can be used again');
  });

  it('marks only the lines that changed nothing', () => {
    expect(lines().map(({ classList }) => classList.contains('break-summary__line--no-change'))).toEqual([false, true]);
  });

  it('names the effects that are still switched on', () => {
    expect(fixture.nativeElement.textContent).not.toContain('Still switched on');

    fixture.componentRef.setInput('stillActive', ['Lantern Wall', 'Quiet Step']);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Still switched on: Lantern Wall, Quiet Step');
  });

  it('shows no empty list', () => {
    fixture.componentRef.setInput('lines', []);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('ul')).toBeNull();
  });
});
