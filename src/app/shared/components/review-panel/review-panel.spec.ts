import { TestBed } from '@angular/core/testing';

import { ReviewPanel } from './review-panel';

describe('ReviewPanel', () => {
  function render(editable: boolean) {
    const fixture = TestBed.createComponent(ReviewPanel);
    fixture.componentRef.setInput('title', 'Traits');
    fixture.componentRef.setInput('editable', editable);
    fixture.detectChanges();
    return { fixture, button: (fixture.nativeElement as HTMLElement).querySelector('button') };
  }

  it('names its section in the Edit link, and reports a press', () => {
    const { fixture, button } = render(true);
    let presses = 0;
    fixture.componentInstance.edit.subscribe(() => presses++);

    button!.click();

    expect(button!.textContent).toBe('Edit Traits');
    expect(presses).toBe(1);
  });

  it('has no Edit link unless it is editable', () => {
    expect(render(false).button).toBeNull();
  });
});
