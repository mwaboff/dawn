import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { NewCardEntry } from './new-card-entry';

describe('NewCardEntry', () => {
  let fixture: ComponentFixture<NewCardEntry>;
  let choices: HTMLButtonElement[];
  let emitted: boolean[];

  beforeEach(() => {
    fixture = TestBed.createComponent(NewCardEntry);
    fixture.componentRef.setInput('card', {
      id: 4, name: 'Deft Maneuvers', description: '', cardType: 'domainCard', subtitle: 'Bone', metadata: { level: 1 },
    });
    fixture.componentRef.setInput('inLoadout', false);
    emitted = [];
    fixture.componentInstance.loadoutChanged.subscribe(value => emitted.push(value));
    fixture.detectChanges();
    choices = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.flow-segmented__choice'));
  });

  it('names the card and where it can go', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.flow-tray__detail')?.textContent).toBe('Bone, level 1');
    expect(el.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Where Deft Maneuvers goes');
  });

  it('emits only when the choice changes', () => {
    choices[1].click();
    choices[0].click();
    expect(emitted).toEqual([true]);
  });

  it('ignores the loadout while it is blocked', () => {
    fixture.componentRef.setInput('loadoutBlocked', 'No room.');
    fixture.detectChanges();
    choices[0].click();
    expect(emitted).toEqual([]);
  });
});
