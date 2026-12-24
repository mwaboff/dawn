import { afterEach, describe, expect, it } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../../../../../../models/encounter-run-api.model';
import { buildMinions, buildRunAdversary, buildStatBlock } from '../../../../../../testing/build-fight';
import { openFight } from '../../../../../../testing/open-fight';
import { RunAdversaryBlock } from './run-adversary-block';

const HORDE = buildStatBlock({
  adversaryType: 'HORDE',
  weaponName: 'Oars',
  attackRange: 'MELEE',
  attackModifier: -1,
  damage: { damageType: 'PHYSICAL', notation: '2d6+3 phy' },
  features: [{ name: 'Horde (1d6+1)' }],
});

describe('RunAdversaryBlock', () => {
  let fixture: ComponentFixture<RunAdversaryBlock>;
  let opened: ReturnType<typeof openFight>;
  const page = (): HTMLElement => fixture.nativeElement;
  const text = () => page().textContent!.replace(/\s+/g, ' ');
  const circles = (label: string) => [...page().querySelectorAll<HTMLButtonElement>(`[aria-label="${label}"] button`)];
  const row = (id = 1) => opened.fight.run()!.adversaries.find(adversary => adversary.id === id)!;

  /** Draws the first row of the roster as it is now. */
  function draw(): void {
    fixture.componentRef.setInput('entry', opened.shown.entries()[0]);
    fixture.detectChanges();
  }

  function show(adversaries: EncounterRunAdversaryResponse[], overrides: Partial<EncounterRunResponse> = {}): void {
    opened = openFight(adversaries, overrides);
    fixture = TestBed.createComponent(RunAdversaryBlock);
    fixture.componentRef.setInput('fight', opened.shown);
    draw();
    document.body.append(page());
  }

  afterEach(() => {
    opened.answerSaves();
    fixture.destroy();
  });

  it('says what it is, how it attacks, and what it was before the fight changed its tier', () => {
    show([buildRunAdversary({ adversary: { ...HORDE, features: [] }, label: 'Old Bram', tierOverride: 2 })]);

    expect(page().querySelector('.block__kind')!.textContent).toBe('Marsh Warden, tier 2 horde, was tier 1');
    expect(text()).toContain('Oars Melee, +2 to hit, 2d6+3 to 2d12+4 physical damage');
    expect(text()).toContain('Changed from tier 1, was 2d6+3 physical');
  });

  it('has the lower damage of a weakened Horde, and says why', () => {
    show([buildRunAdversary({ adversary: HORDE, hitPointMax: 4, hitPointsMarked: 2 })]);

    expect(text()).toContain('Oars Melee, −1 to hit, 1d6+1 physical damage Weakened, was 2d6+3 physical');
  });

  it('has the focus on its name after the last spotlight of a defeated adversary was taken back', () => {
    show([buildRunAdversary({ spotlightsTaken: 1, isDefeated: true })]);
    const back = page().querySelector<HTMLButtonElement>('.spotlight__back')!;
    back.focus();

    back.click();
    draw();

    expect(page().querySelector('.spotlight__back')).toBeNull();
    expect(document.activeElement).toBe(page().querySelector('.block__name'));
  });

  it('says so when the GM may not see the stat block, and can still be marked', () => {
    show([buildRunAdversary({ adversary: buildStatBlock({ restricted: true, expansionName: 'The Drowned Coast' }) })]);

    expect(text()).toContain('The Drowned Coast');
    circles(`${opened.shown.entries()[0].name} HP`)[0].click();
    expect(row().hitPointsMarked).toBe(1);
  });

  it('marks HP and Stress of a single Minion', () => {
    show(buildMinions(1, 2));

    circles('Reed Imp #2 HP')[0].click();
    circles('Reed Imp #2 Stress')[0].click();

    expect(row(2)).toMatchObject({ hitPointsMarked: 1, isDefeated: true, stressMarked: 1 });
    expect(row(1)).toMatchObject({ hitPointsMarked: 0, stressMarked: 0 });
  });

  it('cannot be changed once the fight has ended', () => {
    show([buildRunAdversary({ tokens: 1 })], { status: 'COMPLETED' });

    expect([...page().querySelectorAll('button')].every(button => button.disabled || button.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(page().querySelector('textarea')!.readOnly).toBe(true);
  });

  it('cannot be changed while the fight is being ended', () => {
    show([buildRunAdversary()]);
    opened.fight.underway.set('ending');
    draw();

    expect(circles('Marsh Warden HP').every(({ disabled }) => disabled)).toBe(true);
  });

  it('moves the focus to the marks after "Try again", because that button goes', async () => {
    show([buildRunAdversary()]);
    circles('Marsh Warden HP')[1].click();
    opened.answerSaves(500);
    draw();
    expect(text()).toContain('Not saved: HP');

    page().querySelector<HTMLButtonElement>('.block__problem button')!.click();
    await fixture.whenStable();

    expect(document.activeElement!.getAttribute('aria-label')).toBe('Marsh Warden HP 2');
  });

  it('keeps the focus on the button that takes somebody out and brings them back', () => {
    show([buildRunAdversary()]);
    const button = page().querySelector<HTMLButtonElement>('.block__in-or-out')!;
    expect(button.getAttribute('aria-label')).toBe('Mark as defeated or fled: Marsh Warden');

    button.focus();
    button.click();
    draw();
    expect(row().isDefeated).toBe(true);
    expect(document.activeElement!.getAttribute('aria-label')).toBe('Bring back Marsh Warden');

    button.click();
    expect(row().isDefeated).toBe(false);
  });
});
