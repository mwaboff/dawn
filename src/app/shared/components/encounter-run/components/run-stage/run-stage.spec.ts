import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { buildRunAdversary } from '../../../../testing/build-fight';
import { openFight } from '../../../../testing/open-fight';
import { ShownFight } from '../../shown-fight';
import { RunStage } from './run-stage';

describe('RunStage', () => {
  let fixture: ComponentFixture<RunStage>;
  let fight: ShownFight;
  const page = (): HTMLElement => fixture.nativeElement;
  const keepButtons = () => [...page().querySelectorAll<HTMLButtonElement>('.stage__keep')];
  const names = () => [...page().querySelectorAll('h3')].map(({ textContent }) => textContent);

  beforeEach(() => {
    fight = openFight([1, 2, 3].map(id => buildRunAdversary({ id, displayOrder: id }))).shown;
    fixture = TestBed.createComponent(RunStage);
    fixture.componentRef.setInput('fight', fight);
    fixture.detectChanges();
    document.body.append(page());
  });

  afterEach(() => fixture.destroy());

  it('starts another stat block at its top', () => {
    page().scrollTop = 300;
    fight.open(2);
    fixture.detectChanges();

    expect(page().scrollTop).toBe(0);
  });

  it('leaves the kept stat block as it is while others open beside it', () => {
    fight.open(2);
    fight.toggleKept(2);
    fixture.detectChanges();
    const kept = page().querySelector('.stage__block')!;
    kept.scrollTop = 300;

    fight.open(3);
    fixture.detectChanges();
    fight.open(1);
    fixture.detectChanges();

    expect(names()).toEqual(['Marsh Warden 2', 'Marsh Warden 1']);
    expect(page().querySelector('.stage__block')).toBe(kept);
    expect(kept.scrollTop).toBe(300);
  });

  it('moves the focus to the stat block that stays when the kept one closes', async () => {
    keepButtons()[0].click();
    fight.open(2);
    fixture.detectChanges();
    expect(keepButtons().map(button => button.getAttribute('aria-label'))).toEqual(['Kept open: Marsh Warden 1', 'Keep open: Marsh Warden 2']);

    keepButtons()[0].focus();
    keepButtons()[0].click();
    await fixture.whenStable();

    expect(names()).toEqual(['Marsh Warden 2']);
    expect(document.activeElement).toBe(keepButtons()[0]);
  });
});
