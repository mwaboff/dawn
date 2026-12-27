import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PinnedRules } from '../../../components/rules-reference/pinned-rules.service';
import { PinnedRulesPanel } from './pinned-rules-panel';

describe('PinnedRulesPanel', () => {
  let fixture: ComponentFixture<PinnedRulesPanel>;
  let element: HTMLElement;
  const buttons = () => Array.from(element.querySelectorAll('button'));

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    fixture = TestBed.createComponent(PinnedRulesPanel);
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('opens a pinned topic, and leaves the focus where it is on a click', () => {
    const opened = vi.fn();
    fixture.componentInstance.opened.subscribe(opened);
    const mouseDown = new MouseEvent('mousedown', { cancelable: true });
    buttons()[1].dispatchEvent(mouseDown);
    buttons()[1].click();

    expect(opened).toHaveBeenCalledWith('rests');
    expect(mouseDown.defaultPrevented).toBe(true);
  });

  it('folds the topics away where the room is needed, until the GM unfolds them', () => {
    const topics = buttons().length;
    fixture.componentRef.setInput('canFold', true);
    fixture.detectChanges();
    expect(buttons().map(button => [button.textContent!.trim(), button.ariaExpanded])).toEqual([['Pinned rules', 'false']]);

    buttons()[0].click();
    fixture.detectChanges();
    expect(buttons()).toHaveLength(topics + 1);
    fixture.componentRef.setInput('canFold', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('canFold', true);
    fixture.detectChanges();
    expect(buttons()[0].ariaExpanded).toBe('true');
  });

  it('follows the pins, down to none', () => {
    const pins = TestBed.inject(PinnedRules);
    expect(buttons().map(({ textContent }) => textContent)).toEqual(pins.topics().map(({ title }) => title));
    for (const topic of pins.topics()) pins.toggle(topic);
    fixture.detectChanges();

    expect(buttons()).toEqual([]);
    expect(element.querySelector('.pins__none')?.textContent).toBe('Pin a topic in the rules to keep it here.');
  });
});
