import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { EncounterRunAdversaryResponse } from '../../../../../../models/encounter-run-api.model';
import { buildMinions, buildRunAdversary, buildStatBlock } from '../../../../../../testing/build-fight';
import { rosterOf } from '../../../../roster';
import { RunRosterRow } from './run-roster-row';

describe('RunRosterRow', () => {
  let fixture: ComponentFixture<RunRosterRow>;
  const page = (): HTMLElement => fixture.nativeElement;
  const text = () => page().textContent!.replace(/\s+/g, ' ');
  const circles = (label: string) => [...page().querySelectorAll<HTMLButtonElement>(`[aria-label="${label}"] button`)];

  function show(adversaries: EncounterRunAdversaryResponse[], inputs: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(RunRosterRow);
    fixture.componentRef.setInput('entry', rosterOf(adversaries)[0]);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    document.body.append(page());
  }

  afterEach(() => fixture.destroy());

  it('passes on the marks, and none of them opens the stat block', () => {
    show([buildRunAdversary()]);
    const [hp, stress, opened] = [vi.fn(), vi.fn(), vi.fn()];
    fixture.componentInstance.hpMarked.subscribe(hp);
    fixture.componentInstance.stressMarked.subscribe(stress);
    fixture.componentInstance.opened.subscribe(opened);

    circles('Marsh Warden HP')[2].click();
    circles('Marsh Warden Stress')[1].click();

    expect(hp).toHaveBeenCalledWith(3);
    expect(stress).toHaveBeenCalledWith(2);
    expect(opened).not.toHaveBeenCalled();
  });

  it('shows Difficulty and thresholds', () => {
    show([buildRunAdversary()]);
    expect(text()).toContain('Difficulty 12');
    expect(text()).toContain('5 / 9');
  });

  it('shows the number of a Minion instead of thresholds, and how many are left', () => {
    const [first, second] = buildMinions(1, 2);
    const adversary = { ...first.adversary!, features: [{ name: 'Minion (4)' }] };
    show([{ ...first, adversary, isDefeated: true }, { ...second, adversary }]);

    expect(text()).toContain('Minion 4');
    expect(text()).toContain('1 left');
  });

  it.each([{ marked: 1, isWeakened: false }, { marked: 2, isWeakened: true }])('says that a Horde with $marked of 4 HP marked is weakened: $isWeakened', ({ marked, isWeakened }) => {
    show([buildRunAdversary({ adversary: buildStatBlock({ features: [{ name: 'Horde (1d6+1)' }] }), hitPointsMarked: marked, hitPointMax: 4 })]);
    expect(text().includes('Weakened')).toBe(isWeakened);
  });

  it('shows the condition that changes rolls most, how many more there are, and all of them in its title', () => {
    const adversary = buildStatBlock({ features: [{ name: 'Horde (1d6+1)' }] });
    show([buildRunAdversary({ adversary, stressMarked: 2, hitPointsMarked: 2, conditions: [{ id: 1, name: 'Soaked' }], spotlightsTaken: 1 })]);

    expect(page().querySelector('.row__condition [aria-hidden]')!.textContent).toBe('Vulnerable +2');
    expect(page().querySelector('.row__condition .sr-only')!.textContent).toBe('Vulnerable, Soaked, Weakened');
    expect(page().querySelector<HTMLElement>('.row__name')!.title).toBe('Vulnerable, Soaked, Weakened');
    expect(page().querySelector('.row__state')!.textContent).toBe('Acted');
  });

  it('says that it is defeated instead of its conditions, and what could not be saved instead of both', () => {
    const row = buildRunAdversary({ hitPointsMarked: 3, isDefeated: true, conditions: [{ id: 1, name: 'Hidden' }], spotlightsTaken: 1 });
    show([row]);
    expect(page().querySelector('.row__status')!.textContent!.trim()).toBe('Defeated');

    fixture.componentRef.setInput('notSaved', ['Spotlight']);
    fixture.detectChanges();

    expect(page().querySelector('.row__status')).toBeNull();
    expect(text()).toContain('Not saved: Spotlight');
  });

  it('cannot be marked or saved again while it is readonly', () => {
    show([buildRunAdversary()], { readonly: true, notSaved: ['HP'] });

    expect([...circles('Marsh Warden HP'), ...circles('Marsh Warden Stress')].every(({ disabled }) => disabled)).toBe(true);
    expect(text()).toContain('Not saved: HP');
    expect(page().querySelector('.save-problem__retry')).toBeNull();
  });

  it('cannot be marked for Minions either', () => {
    show(buildMinions(1, 2), { readonly: true });
    expect(circles('Reed Imp defeated').every(({ disabled }) => disabled)).toBe(true);
  });

  it('moves the focus to the name after "Try again", because that button goes', async () => {
    show([buildRunAdversary()], { notSaved: ['HP', 'Stress'] });
    expect(text()).toContain('Not saved: 2 changes');

    page().querySelector<HTMLButtonElement>('.save-problem__retry')!.click();
    await fixture.whenStable();

    expect(document.activeElement!.textContent).toBe('Marsh Warden');
  });
});
