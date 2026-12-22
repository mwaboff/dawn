import { ComponentFixture, TestBed } from '@angular/core/testing';

import { StartingItems } from './starting-items';
import { FLOW_STEP } from '../../../../shared/models/flow-step.model';
import { STARTING_POTIONS, StartingItem } from '../../utils/starting-items.utils';

describe('StartingItems', () => {
  let fixture: ComponentFixture<StartingItems>;
  let el: HTMLElement;

  function render(inputs: { potion?: StartingItem; classItem?: string; classItemOptions?: string[]; cardFormat?: 'beta' } = {}): void {
    fixture = TestBed.createComponent(StartingItems);
    Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  const option = (text: string) =>
    [...el.querySelectorAll('label')].find(l => l.textContent?.includes(text))!.querySelector('input')!;
  const status = () => el.querySelector('[role="status"]')!.textContent;

  it('offers both potions and both class items with nothing preselected', () => {
    render({ classItemOptions: ['A red hat', 'A blue scarf'] });

    expect(el.querySelectorAll('input[type="radio"]').length).toBe(4);
    expect(el.querySelectorAll('input:checked').length).toBe(0);
    expect(status()).toBe('Choose a potion and a class item to continue.');
  });

  it('reports the chosen potion and class item', () => {
    render({ classItemOptions: ['A red hat', 'A blue scarf'] });
    const chosen: unknown[] = [];
    fixture.componentInstance.potionSelected.subscribe(v => chosen.push(v));
    fixture.componentInstance.classItemSelected.subscribe(v => chosen.push(v));

    option('Minor Stamina Potion').click();
    option('A blue scarf').click();

    expect(chosen).toEqual([STARTING_POTIONS[1], 'A blue scarf']);
  });

  it('shows the current choices and no prompt once both are made', () => {
    render({ potion: STARTING_POTIONS[0], classItem: 'A red hat', classItemOptions: ['A red hat', 'A blue scarf'] });

    expect(option('Minor Health Potion').checked).toBe(true);
    expect(option('A red hat').checked).toBe(true);
    expect(status()).toBe('');
  });

  it('lets the player go without when the class has a single item', () => {
    render({ potion: STARTING_POTIONS[0], classItemOptions: ['A lucky coin'] });

    expect(option('No class item').checked).toBe(true);
    expect(status()).toBe('');
  });

  it('hides the class item choice when the class has none', () => {
    render();

    expect(el.querySelectorAll('fieldset').length).toBe(1);
    expect(status()).toBe('Choose a potion to continue.');
  });

  it('tells the page the same sentence it prints', () => {
    render({ potion: STARTING_POTIONS[0], classItemOptions: ['A red hat', 'A blue scarf'] });

    const step = fixture.debugElement.injector.get(FLOW_STEP);
    expect(step.missing()).toBe('Choose a class item to continue.');
    expect(el.querySelector('.flow-missing')!.textContent).toBe(step.missing());

    fixture.componentRef.setInput('classItem', 'A red hat');
    expect(step.missing()).toBeNull();
  });

  it('is a sheet panel in beta only', () => {
    render();
    expect(el.querySelector('.panel')).toBeNull();

    render({ cardFormat: 'beta', classItemOptions: ['A red hat', 'A blue scarf'] });
    expect(el.querySelector('.panel .panel__title')!.textContent).toBe('Starting items');
    expect(el.querySelectorAll('input[type="radio"]').length).toBe(4);
  });
});
