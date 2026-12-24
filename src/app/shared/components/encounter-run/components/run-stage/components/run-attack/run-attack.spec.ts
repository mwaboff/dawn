import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DiceRollerService } from '../../../../../../../core/services/dice-roller.service';
import { AdversaryApiResponse } from '../../../../../../models/adversary-api.model';
import { EncounterRunAdversaryResponse } from '../../../../../../models/encounter-run-api.model';
import { buildRunAdversary, buildStatBlock } from '../../../../../../testing/build-fight';
import { openFight } from '../../../../../../testing/open-fight';
import { ShownFight } from '../../../../shown-fight';
import { RunAttack } from './run-attack';

describe('RunAttack', () => {
  let fixture: ComponentFixture<RunAttack>;
  /** What the dice show, one after the other. */
  let faces: number[];
  const page = (): HTMLElement => fixture.nativeElement;
  const buttons = () => [...page().querySelectorAll('button')];
  /** Without the text that only keeps the width. */
  const labels = () => buttons().map(button => (button.querySelector('span:not(.is-out)') ?? button).textContent!.trim());
  const result = () => page().querySelector('output')!.textContent!.trim().replace(/\s+/g, ' ');
  const roll = (index: number, ...dice: number[]) => {
    faces = dice;
    buttons()[index].click();
    fixture.detectChanges();
  };

  let opened: ReturnType<typeof openFight>;

  function show(stats: Partial<AdversaryApiResponse> = {}, row: Partial<EncounterRunAdversaryResponse> = {}, adjustmentBonusDamage = false): void {
    const adversary = buildStatBlock({ weaponName: 'Oars', attackModifier: 2, damage: { damageType: 'PHYSICAL', notation: '2d6+3 phy' }, ...stats });
    opened = openFight([buildRunAdversary({ adversary, ...row })], { adjustmentBonusDamage });
    const { shown } = opened;
    vi.spyOn(TestBed.inject(DiceRollerService) as unknown as { rollOne(sides: number): number }, 'rollOne').mockImplementation(() => faces.shift()!);
    openBlock(shown);
  }

  function openBlock(shown: ShownFight, index = 0): void {
    fixture = TestBed.createComponent(RunAttack);
    fixture.componentRef.setInput('fight', shown);
    fixture.componentRef.setInput('entry', shown.entries()[index]);
    fixture.detectChanges();
  }

  beforeEach(() => (faces = []));

  it('rolls the attack, alone, with advantage and with disadvantage', () => {
    show();

    roll(0, 11);
    expect(result()).toBe('13 to hit rolled 11, +2');
    roll(1, 4, 17);
    expect(result()).toBe('19 to hit higher of 4 and 17, +2');
    roll(2, 4, 17);
    expect(result()).toBe('6 to hit lower of 4 and 17, +2');
    expect(TestBed.inject(DiceRollerService).history().map(({ total }) => total)).toEqual([6, 19, 13]);
  });

  it('shows the result above the buttons, and brings it into view after each of them', () => {
    show();
    const output = page().querySelector('output')!;
    const scroll = vi.fn();
    output.scrollIntoView = scroll;
    expect(buttons().every(button => output.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    roll(0, 11);
    roll(1, 4, 17);
    roll(2, 4, 17);
    roll(3, 4, 5);

    expect(scroll.mock.calls).toEqual(Array(4).fill([{ block: 'nearest' }]));
  });

  it('marks a critical hit, up to the next attack roll', () => {
    show();
    const isMarked = () => page().querySelector('output')!.classList.contains('is-critical');

    roll(0, 20);
    expect(isMarked()).toBe(true);
    roll(3, 4, 5);
    expect(isMarked()).toBe(true);
    roll(0, 18);
    expect(isMarked()).toBe(false);
  });

  it('writes a result anew also when it is the same as the last, so that a screen reader says it', () => {
    show();
    const total = () => page().querySelector('output b')!;

    roll(0, 11);
    const first = total();
    roll(0, 11);

    expect(total()).not.toBe(first);
    expect(result()).toBe('13 to hit rolled 11, +2');
  });

  it('rolls the damage', () => {
    show();
    roll(3, 4, 5);

    expect(result()).toBe('12 damage 2d6+3: rolled 4, 5, +3');
  });

  it('offers critical damage after a natural 20, until the next attack roll', () => {
    show();
    roll(0, 20);
    expect(result()).toBe('22, critical hit rolled 20, +2');
    expect(labels()[3]).toBe('Roll critical damage');

    roll(3, 4, 5);
    expect(result()).toBe('24 damage 2d6+3: rolled 4, 5, +12, +3');
    expect(labels()[3]).toBe('Roll critical damage');

    roll(0, 18);
    expect(labels()[3]).toBe('Roll damage');
  });

  it('ends the critical damage with the GM turn, and brings it back with that', () => {
    show({}, { spotlightsTaken: 1 });
    roll(0, 20);

    opened.shown.endTurn();
    fixture.detectChanges();
    expect(labels()[3]).toBe('Roll damage');
    expect(result()).toBe('');

    opened.shown.takeBackEnd();
    fixture.detectChanges();
    expect(labels()[3]).toBe('Roll critical damage');
    expect(result()).toBe('22, critical hit rolled 20, +2');
    opened.answerSaves();
  });

  it('keeps a roll from after the end when that is taken back', () => {
    show({}, { spotlightsTaken: 1 });
    roll(0, 20);
    opened.shown.endTurn();
    fixture.detectChanges();
    roll(0, 7);

    opened.shown.takeBackEnd();
    fixture.detectChanges();

    expect([labels()[3], result()]).toEqual(['Roll damage', '9 to hit rolled 7, +2']);
    opened.answerSaves();
  });

  it('forgets the roll when the fight turns out to be in another turn', () => {
    show({}, { spotlightsTaken: 1 });
    roll(0, 20);
    const { fight } = opened;
    const [row] = fight.run()!.adversaries;

    fight.load();
    TestBed.inject(HttpTestingController).expectOne(({ method }) => method === 'GET')
      .flush({ ...fight.run()!, adversaries: [{ ...row, spotlightsTaken: 0 }] });
    fixture.detectChanges();

    expect([labels()[3], result()]).toEqual(['Roll damage', '']);
  });

  it('keeps the last roll and the critical damage of a row while the GM looks at something else', () => {
    show();
    const { fight } = opened;
    fight.load();
    TestBed.inject(HttpTestingController).expectOne(({ method }) => method === 'GET')
      .flush({ ...fight.run()!, adversaries: [fight.run()!.adversaries[0], buildRunAdversary({ id: 2, displayOrder: 1, adversary: fight.run()!.adversaries[0].adversary })] });
    roll(0, 20);

    fixture.destroy();
    openBlock(opened.shown, 1);
    expect([labels()[3], result()]).toEqual(['Roll damage', '']);

    fixture.destroy();
    // Another fight or tab was open, and this one gets a view of its own.
    openBlock(new ShownFight(signal(fight)));
    expect([labels()[3], result()]).toEqual(['Roll critical damage', '22, critical hit rolled 20, +2']);
  });

  it.each([
    { name: 'counts with advantage', index: 1, isCritical: true },
    { name: 'does not count with disadvantage, because the lower die does', index: 2, isCritical: false },
  ])('a single natural 20 $name', ({ index, isCritical }) => {
    show();
    roll(index, 20, 7);

    expect(labels()[3]).toBe(isCritical ? 'Roll critical damage' : 'Roll damage');
  });

  it('has a button for each end of what a changed tier deals', () => {
    show({}, { tierOverride: 3 });
    expect(labels().slice(3)).toEqual(['Roll 3d8+3', 'Roll 3d12+5']);

    roll(0, 20);
    expect(labels().slice(3)).toEqual(['Roll critical 3d8+3', 'Roll critical 3d12+5']);
  });

  it('halves the damage of a weakened Horde in another tier', () => {
    show({ features: [{ name: 'Horde (1d6+1)' }] }, { tierOverride: 3, hitPointsMarked: 2 });
    roll(3, 1, 2, 4);

    expect(result()).toBe('5 damage 3d8+3: rolled 1, 2, 4, +3, half of 10');

    roll(3, 1, 3, 4);
    expect(result()).toBe('6 damage 3d8+3: rolled 1, 3, 4, +3, half of 11');
  });

  it('has no damage to roll where it is fixed', () => {
    show({ damage: { damageType: 'PHYSICAL', notation: '4 phy' } });

    expect(labels()).toEqual(['Roll attack', 'Advantage', 'Disadvantage']);
    expect(page().textContent).toContain('4 physical damage');
  });

  it('reminds of the extra damage of the encounter, before the roll and in its result', () => {
    show({}, {}, true);
    expect(page().textContent).toContain('Extra damage: add 1d4, or 2, to each damage roll.');

    roll(3, 4, 5);

    expect(result()).toBe('12 damage, plus 1d4 or 2 2d6+3: rolled 4, 5, +3');
  });
});
