import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AdversaryTypeKey, battleBudget } from '../../../../../shared/utils/battle-points.utils';
import { addCopies, toFightRows } from '../../fight-roster.utils';
import { FightCopy } from '../../fight.model';
import { BattlePointMeter } from './battle-point-meter';

function rosterOf(types: Partial<Record<AdversaryTypeKey, number>>): FightCopy[] {
  return Object.entries(types).reduce<FightCopy[]>((roster, [adversaryType, count], index) =>
    addCopies(roster, { id: index + 1, name: adversaryType, tier: 1, adversaryType }, count), []);
}
const typesOf = (types: Partial<Record<AdversaryTypeKey, number>>) =>
  Object.entries(types).flatMap(([type, count]) => Array<AdversaryTypeKey>(count).fill(type as AdversaryTypeKey));

describe('BattlePointMeter', () => {
  let fixture: ComponentFixture<BattlePointMeter>;

  function show(types: Partial<Record<AdversaryTypeKey, number>>): void {
    fixture = TestBed.createComponent(BattlePointMeter);
    fixture.componentRef.setInput('rows', toFightRows(rosterOf(types), 4));
    fixture.componentRef.setInput('budget', battleBudget(typesOf(types), 4));
    fixture.detectChanges();
  }
  const text = (selector: string) => fixture.nativeElement.querySelector(selector).textContent.replace(/\s+/g, ' ').trim();
  const segments = (): HTMLElement[] => [...fixture.nativeElement.querySelectorAll('.meter__segment')];

  it.each([
    [{ LEADER: 1 }, '3 of 14 points 11 left'],
    [{ SOLO: 2, STANDARD: 1 }, '12 of 12 points On budget'],
    [{ SOLO: 3 }, '15 of 12 points 3 over'],
  ])('says in words what %j costs', (types, expected) => {
    show(types);

    expect(text('.meter__total')).toBe(expected);
  });

  it('draws a piece per adversary, and one per group of Minions', () => {
    show({ BRUISER: 2, MINION: 5, STANDARD: 1 });

    expect(segments().map(segment => segment.textContent)).toEqual(['4', '4', '1', '1', '2']);
    expect(fixture.nativeElement.querySelectorAll('.meter__segment--elite')).toHaveLength(2);
    expect(fixture.nativeElement.querySelectorAll('.meter__segment--minion')).toHaveLength(2);
  });

  it('draws the points of hidden adversaries too, so that the bar matches the total', () => {
    show({ LEADER: 1 });
    fixture.componentRef.setInput('budget', { ...battleBudget(['LEADER'], 4), spent: 8 });
    fixture.detectChanges();

    expect(segments().map(segment => segment.textContent)).toEqual(['3', '5']);
  });

  it('marks what is past the budget, and keeps the colours of the adversaries', () => {
    show({ SOLO: 3 });

    expect(fixture.nativeElement.querySelector('.meter__beyond').style.left).toBe('80%');
    expect(fixture.nativeElement.querySelectorAll('.meter__segment--elite')).toHaveLength(3);
  });

  it('shows what the next add would make of it, with the change it brings to the budget', () => {
    show({ STANDARD: 5 });

    fixture.componentRef.setInput('preview', {
      label: 'Cave Ogre', budget: battleBudget([...typesOf({ STANDARD: 5 }), 'SOLO'], 4),
    });
    fixture.detectChanges();

    expect(text('.meter__preview')).toBe('With Cave Ogre: 15 of 14. 1 over.');
    expect(text('.meter__segment--ghost')).toBe('+5');
    expect(text('.meter__total')).toBe('10 of 15 points 5 left');
  });
});
