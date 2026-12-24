import { afterEach, describe, expect, it } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { EncounterRunAdversaryResponse } from '../../../../../../models/encounter-run-api.model';
import { buildMinions, buildRunAdversary } from '../../../../../../testing/build-fight';
import { openFight } from '../../../../../../testing/open-fight';
import { RunNote } from './run-note';

describe('RunNote', () => {
  let fixture: ComponentFixture<RunNote>;
  let opened: ReturnType<typeof openFight>;
  const page = (): HTMLElement => fixture.nativeElement;
  const box = () => page().querySelector('textarea')!;

  function draw(): void {
    fixture.componentRef.setInput('entry', opened.shown.entries()[0]);
    fixture.detectChanges();
  }

  function show(...adversaries: EncounterRunAdversaryResponse[]): void {
    opened = openFight(adversaries);
    fixture = TestBed.createComponent(RunNote);
    fixture.componentRef.setInput('fight', opened.shown);
    draw();
    document.body.append(page());
  }

  afterEach(() => fixture.destroy());

  it.each([{ length: 1799, isSaid: false }, { length: 1800, isSaid: true }])('says how much room is left with $length characters: $isSaid', ({ length, isSaid }) => {
    show(buildRunAdversary({ note: 'x'.repeat(length) }));
    expect(page().textContent!.includes(`${length} of 2000 characters`)).toBe(isSaid);
  });

  it('shows what was written on the other Minions of the kind', () => {
    const [first, second] = buildMinions(1, 2);
    show({ ...first, note: 'Asleep' }, { ...second, note: 'Has the key' });

    expect(box().value).toBe('Asleep');
    expect(page().querySelector('.note__other')!.textContent).toBe('Has the key');
  });

  it('says beside the box that it was not saved, and goes back there after "Try again"', async () => {
    show(buildRunAdversary());
    box().value = 'Limping';
    box().dispatchEvent(new Event('input'));
    box().dispatchEvent(new Event('blur'));
    opened.answerSaves(500);
    draw();
    expect(page().querySelector('[role="alert"]')!.textContent).toBe('Not saved');

    page().querySelector<HTMLButtonElement>('.save-problem__retry')!.click();
    await fixture.whenStable();
    opened.answerSaves();
    draw();

    expect(document.activeElement).toBe(box());
    expect(page().querySelector('[role="alert"]')).toBeNull();
    expect(opened.fight.run()!.adversaries[0].note).toBe('Limping');
  });
});
