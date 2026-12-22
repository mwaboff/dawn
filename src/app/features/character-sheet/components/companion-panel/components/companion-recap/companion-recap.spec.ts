import { TestBed } from '@angular/core/testing';

import { CompanionRecap, NewCompanion } from './companion-recap';

describe('CompanionRecap', () => {
  function rows(payload: Partial<NewCompanion['payload']> = {}): string[][] {
    const fixture = TestBed.createComponent(CompanionRecap);
    fixture.componentRef.setInput('companion', {
      payload: { name: 'Moss', attackName: 'Bite', attackRange: 'VERY_CLOSE', damageDice: 'D6', ...payload },
      experiences: [{ name: 'Tracker', modifier: 2 }, { name: ' ', modifier: 2 }],
    });
    fixture.detectChanges();
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll('.recap-row')]
      .map(row => [...row.children].map(cell => cell.textContent!.trim()));
  }

  it('lists what will be saved, leaving out an unnamed Experience', () => {
    expect(rows({ description: 'A grey wolf', evasion: 12, damageType: 'MAGIC', stressMax: 4 })).toEqual([
      ['Name', 'Moss'], ['Description', 'A grey wolf'], ['Evasion', '12'],
      ['Attack', 'Bite d6 Magic, Very Close'], ['Stress', '0 / 4'], ['Tracker', '+2'],
    ]);
  });

  it('shows the values the server fills in for blanks', () => {
    expect(rows()).toEqual([
      ['Name', 'Moss'], ['Evasion', '10'], ['Attack', 'Bite d6 Physical, Very Close'], ['Stress', '0 / 3'], ['Tracker', '+2'],
    ]);
  });
});
