import { afterEach, describe, expect, it } from 'vitest';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { EncounterRunResponse } from '../../../../../../models/encounter-run-api.model';
import { buildRunAdversary } from '../../../../../../testing/build-fight';
import { clickOnce, clickTwice } from '../../../../../../testing/clicks';
import { openFight } from '../../../../../../testing/open-fight';
import { RunCosts } from './run-costs';

describe('RunCosts', () => {
  let fixture: ComponentFixture<RunCosts>;
  let opened: ReturnType<typeof openFight>;
  const fear = signal(2);
  const buttons = (): HTMLButtonElement[] => [...fixture.nativeElement.querySelectorAll('button')];
  const texts = () => buttons().map(button => button.querySelector('span:not(.is-out)')!.textContent);

  function show(description: string, { of = 'adversary', ...overrides }: { of?: 'adversary' | 'environment' } & Partial<EncounterRunResponse> = {}): void {
    fear.set(2);
    const setFear = (value: number) => {
      fear.set(value);
      return { isDropped: signal(false) };
    };
    opened = openFight([buildRunAdversary({ stressMax: 1 })], { campaignId: 7, ...overrides }, { fear, fearFailed: signal(false), setFear });
    fixture = TestBed.createComponent(RunCosts);
    fixture.componentRef.setInput('feature', { name: 'Tidal Grasp', description });
    fixture.componentRef.setInput('fight', opened.shown);
    fixture.componentRef.setInput('entry', of === 'adversary' ? opened.shown.entries()[0] : undefined);
    fixture.detectChanges();
  }

  function press(index = 0, act = clickOnce): void {
    act(buttons()[index]);
    if (fixture.componentInstance.entry()) fixture.componentRef.setInput('entry', opened.shown.entries()[0]);
    fixture.detectChanges();
  }

  afterEach(() => opened.answerSaves());

  it('spends the Fear, and says what is missing when there is not enough', () => {
    show('Spend a Fear to flood the room.');
    expect(texts()).toEqual(['Spend 1 Fear']);
    expect(buttons()[0].getAttribute('aria-label')).toBe('Spend 1 Fear for Tidal Grasp');

    press();
    press();
    expect([fear(), texts()]).toEqual([0, ['Needs 1 Fear']]);
    expect(buttons()[0].getAttribute('aria-disabled')).toBe('true');
    press();

    expect(fear()).toBe(0);
  });

  it.each([
    { cost: 'Spend a Fear', left: 1 },
    { cost: 'Spend any number of Fear', left: 0 },
  ])('leaves $left of 2 Fear after a double click on "$cost"', ({ cost, left }) => {
    show(`${cost} to flood the room.`);

    press(0, clickTwice);

    expect(fear()).toBe(left);
  });

  it.each([
    { cost: 'Spend a Fear', key: 'Enter', repeat: false, isIgnored: false },
    { cost: 'Spend a Fear', key: 'Enter', repeat: true, isIgnored: true },
    { cost: 'Spend a Fear', key: 'Tab', repeat: false, isIgnored: false },
    { cost: 'Spend any number of Fear', key: 'Enter', repeat: false, isIgnored: false },
    { cost: 'Spend any number of Fear', key: 'Enter', repeat: true, isIgnored: false },
    { cost: 'Spend any number of Fear', key: ' ', repeat: false, isIgnored: false },
    { cost: 'Spend any number of Fear', key: 'Tab', repeat: false, isIgnored: false },
  ])('has "$key" on "$cost" ignored, held $repeat: $isIgnored', ({ cost, key, repeat, isIgnored }) => {
    show(`${cost} to flood the room.`);
    const event = new KeyboardEvent('keydown', { key, repeat, cancelable: true });

    buttons()[0].dispatchEvent(event);

    expect(event.defaultPrevented).toBe(isIgnored);
  });

  it('marks the Stress of the adversary', () => {
    show('Mark a Stress to flood the room.');
    press();

    expect(opened.shown.entries()[0].creatures[0].stressMarked).toBe(1);
    expect(texts()).toEqual(['Needs 1 Stress']);
  });

  it('marks it as acted too when that is what it pays for, and says so', () => {
    show('Mark a Stress to spotlight the Marsh Warden.');
    expect(buttons()[0].getAttribute('aria-label')).toBe('Mark 1 Stress for Tidal Grasp, and spotlight it');

    press();

    expect(opened.shown.entries()[0]).toMatchObject({ spotlightsTaken: 1, hasFullStress: true });
  });

  it('has a Fear button for an environment, which has no Stress of its own', () => {
    show('Spend a Fear to flood the room. Mark a Stress to do it again.', { of: 'environment' });
    expect(texts()).toEqual(['Spend 1 Fear']);

    press();

    expect(fear()).toBe(1);
  });

  it.each([
    { name: 'without a Fear counter', overrides: { campaignId: undefined }, buttonCount: 1 },
    { name: 'after the fight', overrides: { status: 'COMPLETED' as const }, buttonCount: 0 },
  ])('only says the cost $name', ({ overrides, buttonCount }) => {
    show('Spend a Fear and mark a Stress to flood the room.', overrides);

    expect(buttons().length).toBe(buttonCount);
    expect(fixture.nativeElement.querySelector('.cost--text').textContent).toBe('Spend 1 Fear');
  });
});
