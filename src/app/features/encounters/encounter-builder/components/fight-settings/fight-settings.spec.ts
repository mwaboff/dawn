import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AdversaryTypeKey, ChosenAdjustments, battleBudget } from '../../../../../shared/utils/battle-points.utils';
import { FightSettings } from './fight-settings';

describe('FightSettings', () => {
  let fixture: ComponentFixture<FightSettings>;

  function show(types: AdversaryTypeKey[], chosen: ChosenAdjustments = {}, partySize = 4): void {
    fixture = TestBed.createComponent(FightSettings);
    fixture.componentRef.setInput('partySize', partySize);
    fixture.componentRef.setInput('budget', battleBudget(types, partySize, chosen));
    fixture.detectChanges();
  }
  const pressed = () => [...fixture.nativeElement.querySelectorAll('[aria-pressed="true"]')].map(button => button.textContent.trim());
  const reasons = () => [...fixture.nativeElement.querySelectorAll('.settings__reasons li')]
    .map(line => line.textContent.replace(/\s+/g, ' ').trim());
  const button = (label: string): HTMLButtonElement => [...fixture.nativeElement.querySelectorAll('button')]
    .find(candidate => (candidate.getAttribute('aria-label') ?? candidate.textContent.trim()) === label);

  it('gives a line for each thing that changes the budget, chosen or automatic', () => {
    show(['SOLO', 'SOLO'], { easier: true, bonusDamage: true, lowerTier: true });

    expect(reasons()).toEqual([
      '−1 You chose Easier',
      '−2 Every hit deals 1d4 more',
      '+1 An adversary from a lower tier',
      '−2 Automatic: two or more Solos in one fight',
    ]);
  });

  it('says where the extra point without heavier adversaries comes from', () => {
    show(['STANDARD']);

    expect(reasons()).toEqual(['+1 Automatic: no Bruiser, Horde, Leader or Solo']);
  });

  it.each<[ChosenAdjustments, string[]]>([
    [{}, ['Normal']],
    [{ easier: true }, ['Easier']],
    [{ harder: true, bonusDamage: true }, ['Harder', '1d4 more on every hit']],
    // Only an encounter saved before there was one choice can be both.
    [{ easier: true, harder: true }, ['Easier', 'Harder']],
  ])('shows %j as chosen', (chosen, expected) => {
    show([], chosen);

    expect(pressed()).toEqual(expected);
  });

  it('reports what is pressed', () => {
    show([]);
    const pressedOutputs: unknown[] = [];
    fixture.componentInstance.difficultyChosen.subscribe(value => pressedOutputs.push(value));
    fixture.componentInstance.bonusDamageToggled.subscribe(() => pressedOutputs.push('damage'));
    fixture.componentInstance.tierChosen.subscribe(tier => pressedOutputs.push(`tier ${tier}`));
    fixture.componentInstance.partySizeStepped.subscribe(value => pressedOutputs.push(value));

    button('Harder').click();
    button('1d4 more on every hit').click();
    button('Tier 2').click();
    button('One player more').click();

    expect(pressedOutputs).toEqual(['harder', 'damage', 'tier 2', 1]);
  });

  it('names the adversary that earns the point for a lower tier', () => {
    show(['BRUISER'], { lowerTier: true });
    fixture.componentRef.setInput('lowerTierName', 'Giant Rat');
    fixture.detectChanges();

    expect(reasons()).toEqual(['+1 Automatic: Giant Rat is below the party’s tier']);
  });

  it.each([[1, 'One player fewer'], [12, 'One player more']])('goes no further at %d players', (partySize, label) => {
    show([], {}, partySize);
    const steps: number[] = [];
    fixture.componentInstance.partySizeStepped.subscribe(step => steps.push(step));

    button(label).click();

    expect(steps).toEqual([]);
    expect(button(label).getAttribute('aria-disabled')).toBe('true');
  });
});
