import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FlowFooter } from './flow-footer';

describe('FlowFooter', () => {
  let fixture: ComponentFixture<FlowFooter>;
  let events: string[];

  const el = () => fixture.nativeElement as HTMLElement;
  const primary = () => el().querySelector<HTMLButtonElement>('.flow-footer__next')!;
  const back = () => el().querySelector<HTMLButtonElement>('.flow-footer__back');

  function render(inputs: Partial<Record<'previousLabel' | 'nextLabel' | 'missing' | 'fixLabel' | 'locked' | 'busy', unknown>>): void {
    fixture = TestBed.createComponent(FlowFooter);
    fixture.componentRef.setInput('submitLabel', 'Create Character');
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    events = [];
    fixture.componentInstance.fix.subscribe(() => events.push('fix'));
    fixture.componentInstance.previous.subscribe(() => events.push('previous'));
    fixture.componentInstance.next.subscribe(() => events.push('next'));
    fixture.componentInstance.submitted.subscribe(() => events.push('submitted'));
    fixture.detectChanges();
  }

  it('has no Back button on the first step', () => {
    render({ nextLabel: 'Subclass' });

    expect(back()).toBeNull();
  });

  it('goes back and on, naming both steps', () => {
    render({ previousLabel: 'Class', nextLabel: 'Ancestry' });
    back()?.click();
    primary().click();

    expect(events).toEqual(['previous', 'next']);
    expect(back()?.getAttribute('aria-label')).toBe('Back to Class');
    expect(primary().getAttribute('aria-label')).toBe('Go to next step: Ancestry');
  });

  it.each([undefined, null])('submits on the last step, where the next label is %s', (nextLabel) => {
    render({ previousLabel: 'Domain Cards', nextLabel });
    primary().click();

    expect(events).toEqual(['submitted']);
    expect(primary().textContent?.trim()).toBe('Create Character');
  });

  it('keeps a closed Next focusable and described by the reason', () => {
    render({ nextLabel: 'Traits', missing: 'Choose a community to continue.' });
    primary().click();

    expect(events).toEqual([]);
    expect(primary().disabled).toBe(false);
    expect(primary().getAttribute('aria-disabled')).toBe('true');
    const reason = el().querySelector(`#${primary().getAttribute('aria-describedby')}`);
    expect(reason?.textContent).toBe('Choose a community to continue.');
  });

  it('offers a way to fix what is missing, only while something is', () => {
    render({ missing: 'Give your character a name to create it.', fixLabel: 'Go to the name' });
    el().querySelector<HTMLButtonElement>('.flow-footer__fix')!.click();
    expect(events).toEqual(['fix']);

    render({ fixLabel: 'Go to the name' });
    expect(el().querySelector('.flow-footer__fix')).toBeNull();
  });

  it('does not submit again while a save is running', () => {
    render({ previousLabel: 'Domain Cards', locked: true, busy: true });
    primary().click();

    expect(events).toEqual([]);
    expect(back()?.disabled).toBe(true);
  });

  it('can still submit while locked, to finish a save that failed part way', () => {
    render({ previousLabel: 'Domain Cards', locked: true });
    primary().click();

    expect(events).toEqual(['submitted']);
  });
});
