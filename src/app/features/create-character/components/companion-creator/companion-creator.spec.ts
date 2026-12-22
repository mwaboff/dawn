import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';

import { CompanionCreator } from './companion-creator';
import { CompanionDraft } from '../../models/companion-draft.model';

@Component({
  imports: [CompanionCreator],
  template: `
    <app-companion-creator [initialDraft]="initialDraft()" (draftChanged)="onDraftChanged($event)" />
  `,
})
class TestHost {
  initialDraft = signal<CompanionDraft | null>(null);
  lastDraft: CompanionDraft | null | undefined;

  onDraftChanged(draft: CompanionDraft | null): void {
    this.lastDraft = draft;
  }
}

describe('CompanionCreator', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TestHost] }).compileComponents();
    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  function setInput(name: string, value: string): void {
    const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`#${name}`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function toggleOn(): void {
    const checkbox = el.querySelector<HTMLInputElement>('.companion-toggle input[type="checkbox"]')!;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('defaults to skipped: toggle off, no form rendered, null draft', () => {
    expect(el.querySelector('.companion-sheet')).toBeFalsy();
    expect(el.querySelector('.companion-step__empty')).toBeTruthy();
  });

  it('reveals the companion form when the toggle is switched on', () => {
    toggleOn();

    expect(el.querySelector('.companion-sheet')).toBeTruthy();
    expect(el.querySelectorAll('.companion-experience-row').length).toBe(2);
  });

  it('emits null while the toggle is off', () => {
    fixture.detectChanges();
    expect(host.lastDraft).toBeUndefined();
  });

  it('emits null when the toggle is switched back off, even with data typed in', () => {
    toggleOn();
    setInput('name', 'Rufus');
    expect(host.lastDraft).not.toBeNull();

    const checkbox = el.querySelector<HTMLInputElement>('.companion-toggle input[type="checkbox"]')!;
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(host.lastDraft).toBeNull();
  });

  it('defaults the form to the printed starting values once toggled on', () => {
    toggleOn();

    const evasionInput = el.querySelector<HTMLInputElement>('#evasion')!;
    const rangeSelect = el.querySelector<HTMLSelectElement>('#attackRange')!;
    const diceSelect = el.querySelector<HTMLSelectElement>('#damageDice')!;
    const stressInput = el.querySelector<HTMLInputElement>('#stressMax')!;
    expect(evasionInput.value).toBe('10');
    expect(rangeSelect.value).toBe('MELEE');
    expect(diceSelect.value).toBe('D6');
    expect(stressInput.value).toBe('3');
  });

  it('emits an incomplete draft as-is -- completeness is decided by the parent at submit time', () => {
    toggleOn();
    setInput('name', 'Rufus');

    expect(host.lastDraft?.payload.name).toBe('Rufus');
    expect(host.lastDraft?.payload.attackName).toBe('');
  });

  it('emits the full payload once required fields are filled in', () => {
    toggleOn();
    setInput('name', 'Rufus');
    setInput('attackName', 'Bite');

    expect(host.lastDraft?.payload).toEqual({
      name: 'Rufus',
      description: undefined,
      evasion: 10,
      attackName: 'Bite',
      attackRange: 'MELEE',
      damageDice: 'D6',
      damageType: 'PHYSICAL',
      stressMax: 3,
    });
  });

  it.each([
    ['evasion', '50', '51'],
    ['stressMax', '20', '21'],
  ])('flags a %s above what can be saved', (field, allowed, tooHigh) => {
    toggleOn();

    setInput(field, allowed);
    expect(host.lastDraft?.hasInvalidValues).toBe(false);

    setInput(field, tooHigh);
    expect(host.lastDraft?.hasInvalidValues).toBe(true);
    expect(el.querySelector('.field-error')?.textContent).toContain(`must be at most ${allowed}`);
  });

  it('flags a description longer than can be saved', () => {
    toggleOn();
    setInput('description', 'x'.repeat(5001));
    expect(host.lastDraft?.hasInvalidValues).toBe(true);
  });

  it('does not flag fields that are merely still blank', () => {
    toggleOn();
    setInput('name', 'Rufus');
    expect(host.lastDraft?.hasInvalidValues).toBe(false);
  });

  it('reports the chosen damage type', () => {
    toggleOn();
    const select = el.querySelector<HTMLSelectElement>('#damageType')!;
    select.value = 'MAGIC';
    select.dispatchEvent(new Event('change'));

    expect(host.lastDraft?.payload.damageType).toBe('MAGIC');
  });

  it('starts with two empty, fixed-+2 experience rows and reports them on change', () => {
    toggleOn();

    const expInputs = el.querySelectorAll<HTMLInputElement>('.companion-experience-row input');
    expect(expInputs.length).toBe(2);
    expect(host.lastDraft?.experiences).toEqual([
      { name: '', modifier: 2 },
      { name: '', modifier: 2 },
    ]);

    expInputs[0].value = 'Tracker';
    expInputs[0].dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(host.lastDraft?.experiences).toEqual([
      { name: 'Tracker', modifier: 2 },
      { name: '', modifier: 2 },
    ]);
  });

  it('never lets the Experience modifier be anything other than +2, however the name is edited', () => {
    toggleOn();

    const expInputs = el.querySelectorAll<HTMLInputElement>('.companion-experience-row input');
    expInputs[0].value = 'Tracker';
    expInputs[0].dispatchEvent(new Event('input'));
    expInputs[1].value = 'Loyal Guardian';
    expInputs[1].dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(host.lastDraft?.experiences.every(exp => exp.modifier === 2)).toBe(true);
  });

  it('shows the fixed +2 badge next to each experience row, not an editable modifier', () => {
    toggleOn();

    const badges = el.querySelectorAll('.companion-experience-modifier');
    expect(badges.length).toBe(2);
    badges.forEach(badge => expect(badge.textContent?.trim()).toBe('+2'));
  });

  it('restores a previously-entered draft, including an incomplete one, via initialDraft', () => {
    const restoredFixture = TestBed.createComponent(TestHost);
    const restoredEl = restoredFixture.nativeElement as HTMLElement;
    restoredFixture.componentInstance.initialDraft.set({
      payload: {
        name: 'Rufus',
        description: undefined,
        evasion: 10,
        attackName: '',
        attackRange: 'MELEE',
        damageDice: 'D6',
        damageType: 'MAGIC',
        stressMax: 3,
      },
      experiences: [{ name: 'Tracker', modifier: 2 }, { name: '', modifier: 2 }],
    });
    restoredFixture.detectChanges();

    expect(restoredEl.querySelector('.companion-sheet')).toBeTruthy();
    const nameInput = restoredEl.querySelector<HTMLInputElement>('#name')!;
    const attackNameInput = restoredEl.querySelector<HTMLInputElement>('#attackName')!;
    expect(nameInput.value).toBe('Rufus');
    expect(attackNameInput.value).toBe('');
    expect(restoredEl.querySelector<HTMLSelectElement>('#damageType')!.value).toBe('MAGIC');

    const expInputs = restoredEl.querySelectorAll<HTMLInputElement>('.companion-experience-row input');
    expect(expInputs[0].value).toBe('Tracker');
    expect(expInputs[1].value).toBe('');
  });

  it('rejects disallowed characters in an experience name, same rule as a character\'s own Experiences', () => {
    toggleOn();

    const expInputs = el.querySelectorAll<HTMLInputElement>('.companion-experience-row input');
    expInputs[0].value = 'Tracker!!!';
    expInputs[0].dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(el.querySelector('.field-error')?.textContent).toContain('Only letters, numbers, spaces, hyphens');
    expect(host.lastDraft?.experiences[0].name).toBe('Tracker');
  });

  it('points out a value that cannot be saved once the page hands the draft back', () => {
    const creator = fixture.debugElement.children[0].componentInstance as CompanionCreator;
    toggleOn();
    setInput('evasion', '51');
    host.initialDraft.set(host.lastDraft!);
    fixture.detectChanges();
    expect(creator.missing()).toBe('Fix the companion values that show an error to continue.');

    setInput('evasion', '50');
    host.initialDraft.set(host.lastDraft!);
    fixture.detectChanges();
    expect(creator.missing()).not.toContain('show an error');
  });

  it('says what an unfinished companion still needs, in the step itself, until it is finished or unticked', () => {
    const creator = fixture.debugElement.children[0].componentInstance as CompanionCreator;
    const handBack = () => {
      host.initialDraft.set(host.lastDraft!);
      fixture.detectChanges();
    };
    const status = () => el.querySelector('.companion-step__status')!.textContent;
    const nameExperience = (index: number, name: string) => {
      const input = el.querySelectorAll<HTMLInputElement>('.companion-experience-row input')[index];
      input.value = name;
      input.dispatchEvent(new Event('input'));
      handBack();
    };
    expect(creator.missing()).toBeNull();

    toggleOn();
    handBack();
    expect(status()).toBe('Give your companion a name, or untick "Bring a companion" to continue.');

    setInput('name', 'Rufus');
    handBack();
    expect(status()).toBe('Give your companion an attack name, or untick "Bring a companion" to continue.');

    setInput('attackName', 'Bite');
    handBack();
    expect(status()).toBe('Give your companion two Experiences, or untick "Bring a companion" to continue.');

    nameExperience(0, 'Tracker');
    expect(status()).toBe('Give your companion a second Experience, or untick "Bring a companion" to continue.');

    nameExperience(1, 'Loyal Guardian');
    expect(creator.missing()).toBeNull();
    expect(status()).toBe('');

    nameExperience(1, '');
    expect(creator.missing()).not.toBeNull();

    const checkbox = el.querySelector<HTMLInputElement>('.companion-toggle input[type="checkbox"]')!;
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change'));
    handBack();
    expect(creator.missing()).toBeNull();
  });
});
