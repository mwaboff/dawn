import { afterEach, describe, expect, it } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../../../../../../models/encounter-run-api.model';
import { buildRunAdversary } from '../../../../../../testing/build-fight';
import { openFight } from '../../../../../../testing/open-fight';
import { RunConditions } from './run-conditions';

describe('RunConditions', () => {
  let fixture: ComponentFixture<RunConditions>;
  let opened: ReturnType<typeof openFight>;
  const page = (): HTMLElement => fixture.nativeElement;
  const chip = (text: string) => [...page().querySelectorAll<HTMLButtonElement>('.conditions__chip')].find(({ textContent }) => textContent!.includes(text))!;
  const conditions = () => opened.shown.entries()[0].conditions;

  async function draw(): Promise<void> {
    fixture.componentRef.setInput('entry', opened.shown.entries()[0]);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function show(row: Partial<EncounterRunAdversaryResponse> = {}, overrides: Partial<EncounterRunResponse> = {}): Promise<void> {
    opened = openFight([buildRunAdversary(row)], overrides);
    fixture = TestBed.createComponent(RunConditions);
    fixture.componentRef.setInput('fight', opened.shown);
    document.body.append(page());
    await draw();
  }

  async function press(text: string): Promise<void> {
    chip(text).click();
    await draw();
  }

  afterEach(() => {
    opened.answerSaves();
    fixture.destroy();
  });

  it('switches one of the book on and off with one click each', async () => {
    await show();

    await press('Hidden');
    expect(conditions()).toEqual(['Hidden']);
    expect(chip('Hidden').getAttribute('aria-pressed')).toBe('true');
    await press('Hidden');

    expect(conditions()).toEqual([]);
  });

  it('is Vulnerable by itself with full Stress, says why, and cannot be switched off then', async () => {
    await show({ stressMarked: 2 });
    expect(chip('Vulnerable').getAttribute('aria-label')).toBe('Vulnerable, because all Stress is marked');

    await press('Vulnerable');

    expect(chip('Vulnerable').getAttribute('aria-pressed')).toBe('true');
    expect(opened.fight.hasUnsavedChanges()).toBe(false);
  });

  it("takes one with the GM's own name, and removes it with one click", async () => {
    await show();
    await press('Other');
    const input = page().querySelector('input')!;
    expect(document.activeElement).toBe(input);

    input.value = '  Soaked ';
    page().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await draw();
    expect(conditions()).toEqual(['Soaked']);
    expect(document.activeElement).toBe(chip('Other'));
    await press('Soaked');

    expect(conditions()).toEqual([]);
    expect(document.activeElement).toBe(chip('Other'));
  });

  it('switches on the one of the book when the GM types its name', async () => {
    await show();
    await press('Other');

    page().querySelector('input')!.value = 'restrained';
    page().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await draw();

    expect(conditions()).toEqual(['Restrained']);
    expect(chip('Restrained').getAttribute('aria-pressed')).toBe('true');
  });

  it('puts the name away with Escape, and nothing behind it closes', async () => {
    await show();
    await press('Other');

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    page().querySelector('input')!.dispatchEvent(escape);
    await draw();

    expect(page().querySelector('input')).toBeNull();
    expect(escape.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(chip('Other'));
  });

  it('changes nothing after the fight', async () => {
    await show({ conditions: [{ id: 1, name: 'Soaked' }] }, { status: 'COMPLETED' });

    await press('Hidden');
    await press('Soaked');

    expect(conditions()).toEqual(['Soaked']);
    expect(chip('Other')).toBeUndefined();
  });
});
