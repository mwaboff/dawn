import { TestBed } from '@angular/core/testing';

import { AdversaryTypeKey, battleBudget } from '../../../../../shared/utils/battle-points.utils';
import { BudgetBar } from './budget-bar';

describe('BudgetBar', () => {
  function show(solos: number, open = false) {
    const fixture = TestBed.createComponent(BudgetBar);
    fixture.componentRef.setInput('rows', []);
    fixture.componentRef.setInput('budget', battleBudget(Array<AdversaryTypeKey>(solos).fill('SOLO'), 4));
    fixture.componentRef.setInput('open', open);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.bar');
    return { fixture, button, text: () => button.textContent!.replace(/\s+/g, ' ').trim() };
  }

  it.each([
    [0, '0 of 14 points, 14 left'],
    [2, '10 of 12 points, 2 left'],
    [3, '15 of 12 points, 3 over'],
  ])('says in words where %d Solos leave the budget', (solos, expected) => {
    expect(show(solos).text()).toContain(expected);
  });

  it('asks to open and to close the fight, and says which it is', () => {
    const { fixture, button, text } = show(0);
    let presses = 0;
    fixture.componentInstance.toggled.subscribe(() => presses++);
    expect([button.getAttribute('aria-expanded'), text().includes('This fight (0)')]).toEqual(['false', true]);

    button.click();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    expect([presses, button.getAttribute('aria-expanded'), text().endsWith('Close')]).toEqual([1, 'true', true]);
  });
});
