import { describe, expect, it } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { buildRunAdversary } from '../../../../testing/build-fight';
import { clickOnce, clickTwice } from '../../../../testing/clicks';
import { openFight } from '../../../../testing/open-fight';
import { RunTurn } from './run-turn';

describe('RunTurn', () => {
  let fixture: ComponentFixture<RunTurn>;
  let opened: ReturnType<typeof openFight>;
  const button = (): HTMLButtonElement => fixture.nativeElement.querySelector('button');
  const text = () => button().textContent!.trim().replace(/\s+/g, ' ');

  function show(...spotlights: number[]): void {
    opened = openFight(spotlights.map((spotlightsTaken, id) => buildRunAdversary({ id, displayOrder: id, spotlightsTaken })));
    fixture = TestBed.createComponent(RunTurn);
    fixture.componentRef.setInput('fight', opened.shown);
    fixture.detectChanges();
  }

  function press(act = clickOnce): void {
    act(button());
    fixture.detectChanges();
  }

  it('has nothing to end before somebody has acted', () => {
    show(0, 0);

    expect(text()).toBe('End GM turn');
    expect(button().getAttribute('aria-disabled')).toBe('true');
    press();
    expect(opened.fight.hasUnsavedChanges()).toBe(false);
  });

  it('says how many have acted, ends the turn, and takes that back', () => {
    show(2, 1, 0);
    expect(text()).toBe('End GM turn 2 acted');

    press();
    expect(text()).toBe('Turn ended Take back');
    expect(button().getAttribute('aria-disabled')).toBe('false');
    press();

    expect(text()).toBe('End GM turn 2 acted');
    opened.answerSaves();
  });

  it.each(['mouse', 'finger'] as const)('only ends it with a double click by %s', by => {
    show(1);
    press(target => clickTwice(target, by));

    expect(text()).toBe('Turn ended Take back');
    opened.answerSaves();
  });
});
