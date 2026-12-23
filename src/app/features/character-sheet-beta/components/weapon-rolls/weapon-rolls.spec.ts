import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DiceRollerService } from '../../../../core/services/dice-roller.service';
import { RollOptionsDirective } from '../../../../shared/components/roll-options/roll-options.directive';
import { By } from '@angular/platform-browser';
import { WeaponDisplay } from '../../../character-sheet/models/character-sheet-view.model';
import { ActionSheet } from '../../models/card-action.model';
import { sheet } from '../../utils/actions/testing/action-fixtures';
import { WeaponRolls } from './weapon-rolls';

const club: WeaponDisplay = {
  id: 1,
  inventoryEntryId: 1,
  name: 'Oak Club',
  isPrimary: true,
  damage: '2d8+3 Phy',
  damageDice: { type: 'd8', diceCount: null, modifier: 3 },
  trait: 'Strength',
  range: 'Melee',
  burden: 'ONE_HANDED',
  features: [],
};

describe('WeaponRolls', () => {
  let fixture: ComponentFixture<WeaponRolls>;
  let trigger: ReturnType<typeof vi.fn>;

  beforeEach(() => TestBed.configureTestingModule({ imports: [WeaponRolls] }));

  function draw(weapon: Partial<WeaponDisplay> = {}, stats: Partial<ActionSheet> = {}): void {
    trigger = vi.spyOn(TestBed.inject(DiceRollerService), 'externalTrigger') as unknown as typeof trigger;
    fixture = TestBed.createComponent(WeaponRolls);
    fixture.componentRef.setInput('weapon', { ...club, ...weapon });
    fixture.componentRef.setInput('sheet', sheet(stats));
    fixture.detectChanges();
  }

  const buttons = () => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'));
  const attack = () => buttons()[0];
  const damage = () => buttons()[1];
  const indicators = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.mod-indicator'))
    .map(element => element.getAttribute('aria-label'));

  it('rolls damage with the weapon’s modifier once and each bonus by name', () => {
    draw({}, { damageBonuses: [{ label: 'Bonfire', value: 10 }] });

    damage().click();

    expect(trigger).toHaveBeenCalledWith(expect.objectContaining({
      dice: [{ type: 'd8', count: 2 }],
      modifiers: [{ label: 'Oak Club', value: 3 }, { label: 'Bonfire', value: 10 }],
      label: 'Oak Club Damage',
    }));
    expect(indicators()).toEqual(['Damage modifier: 13, modified from base 3 by +10 from Bonfire']);
  });

  it('rolls an attack with the trait, the weapon’s own bonus and each bonus by name', () => {
    const features = [{
      name: 'Balanced', description: '', tags: [],
      modifiers: [{ label: '+1 Attack Roll', target: 'ATTACK_ROLL', operation: 'ADD' as const, value: 1 }],
    }];
    draw({ features }, { attackBonuses: [{ label: 'Keen Edge', value: 2 }] });
    expect(attack().textContent).toBe('Attack +4');
    expect(attack().getAttribute('aria-label')).toBe('Attack +4 with Oak Club');
    expect(fixture.nativeElement.querySelector('.weapon-rolls__text').textContent).toBe('Strength');

    attack().click();

    expect(trigger).toHaveBeenCalledWith(expect.objectContaining({
      includeDuality: true,
      modifiers: [{ label: 'Strength', value: 1 }, { label: 'Balanced', value: 1 }, { label: 'Keen Edge', value: 2 }],
      label: 'Oak Club Attack',
    }));
  });

  it('offers advantage on the attack only', () => {
    draw();
    const menus = fixture.debugElement.queryAll(By.directive(RollOptionsDirective));
    expect(menus.map(({ nativeElement }) => nativeElement)).toEqual([attack()]);

    menus[0].injector.get(RollOptionsDirective).rollOptionSelected.emit('advantage');

    expect(trigger).toHaveBeenCalledWith(expect.objectContaining({ advantage: 'advantage' }));
  });

  it('writes a negative attack modifier with one sign', () => {
    draw({ trait: 'Knowledge' });

    expect(attack().textContent).toBe('Attack -1');
  });

  it('puts the attack before the damage, as they are rolled', () => {
    draw();

    expect(buttons().map(({ textContent }) => textContent)).toEqual(['Attack +1', '2d8+3 Phy']);
  });

  it('shows no indicators without bonuses', () => {
    draw();

    expect(indicators()).toEqual([]);
  });

  it('shows text without a button for what can’t be rolled', () => {
    draw({ damageDice: null, trait: '' });

    expect(buttons()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('2d8+3 Phy');
  });
});
