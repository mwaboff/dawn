import { TestBed } from '@angular/core/testing';

import { PaneSwitch } from './pane-switch';

describe('PaneSwitch', () => {
  it('changes the pane, and says which one shows', () => {
    const fixture = TestBed.createComponent(PaneSwitch);
    fixture.componentRef.setInput('pane', 'adversaries');
    fixture.componentRef.setInput('list', 'adversaries');
    fixture.detectChanges();
    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];

    buttons[1].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.pane()).toBe('environments');
    expect(buttons.map(button => button.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  });
});
