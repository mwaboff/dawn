import { TestBed } from '@angular/core/testing';

import { PaneSwitch } from './pane-switch';

describe('PaneSwitch', () => {
  function show(pointsLeft: number) {
    const fixture = TestBed.createComponent(PaneSwitch);
    fixture.componentRef.setInput('pane', 'adversaries');
    fixture.componentRef.setInput('list', 'adversaries');
    fixture.componentRef.setInput('pointsLeft', pointsLeft);
    fixture.detectChanges();
    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    return { fixture, buttons };
  }

  it('changes the pane, and says which one shows', () => {
    const { fixture, buttons } = show(2);

    buttons[2].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.pane()).toBe('fight');
    expect(buttons.map(button => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
  });

  it.each([[2, '2 left'], [0, 'On budget'], [-3, '3 over']])('says in words that %d points are left', (left, label) => {
    expect(show(left).buttons[2].textContent).toContain(label);
  });
});
