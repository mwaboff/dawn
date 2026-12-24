import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';

import { EncounterRunAdversaryResponse } from '../../models/encounter-run-api.model';
import { buildMinions, buildRunAdversary, buildStatBlock } from '../../testing/build-fight';
import { openFight } from '../../testing/open-fight';
import { RunRoster } from './components/run-roster/run-roster';
import { RunStage } from './components/run-stage/run-stage';

/** These have a size of their own, or lie over the rest. Whatever a mark brings up belongs in one of them. */
const FIXED_PLACES = '.row__top, .block__problem, .note__head';

/**
 * A GM clicks fast, so nothing may move under the next click. There is no layout in a spec, but an element
 * that a mark adds or takes away anywhere else is what would move the circles below it.
 */
describe('a mark', () => {
  function elementsAround(...adversaries: EncounterRunAdversaryResponse[]) {
    const { shown, answerSaves } = openFight(adversaries);
    const fixtures = [TestBed.createComponent(RunRoster), TestBed.createComponent(RunStage)];
    fixtures.forEach(({ componentRef }) => componentRef.setInput('fight', shown));
    const elements = () => fixtures.flatMap(fixture => {
      fixture.detectChanges();
      const all: HTMLElement[] = [...fixture.nativeElement.querySelectorAll('*')];
      return all.filter(element => !element.closest(FIXED_PLACES)).map(({ localName, classList }) => `${localName}.${[...classList].find(name => !name.startsWith('is-')) ?? ''}`);
    });
    return { shown, answerSaves, elements, text: () => fixtures.map(({ nativeElement }) => nativeElement.textContent).join() };
  }

  it('that defeats somebody adds nothing outside the fixed places', () => {
    const { shown, answerSaves, elements, text } = elementsAround(buildRunAdversary());
    const before = elements();

    shown.markHp(shown.entries()[0], 3);

    expect(elements()).toEqual(before);
    expect(text()).toContain('Defeated');
    answerSaves();
  });

  it('that defeats a Minion adds nothing outside them', () => {
    const { shown, answerSaves, elements } = elementsAround(...buildMinions(1, 2));
    const before = elements();

    shown.markHp(shown.entries()[0], 2);

    expect(elements()).toEqual(before);
    answerSaves();
  });

  it('that fills the Stress adds nothing outside them', () => {
    const { shown, answerSaves, elements } = elementsAround(buildRunAdversary());
    const before = elements();

    shown.markCreatureStress(1, 2);

    expect(elements()).toEqual(before);
    answerSaves();
  });

  it('that weakens a Horde adds nothing outside them', () => {
    const adversary = buildStatBlock({ weaponName: 'Oars', damage: { damageType: 'PHYSICAL', notation: '2d6+3 phy' }, features: [{ name: 'Horde (1d6+1)' }] });
    const { shown, answerSaves, elements, text } = elementsAround(buildRunAdversary({ adversary, hitPointMax: 4 }));
    const before = elements();

    shown.markHp(shown.entries()[0], 2);

    expect(elements()).toEqual(before);
    expect(text()).toContain('Weakened, was 2d6+3 phy');
    answerSaves();
  });

  it('that cannot be saved adds nothing outside them', () => {
    const { shown, answerSaves, elements, text } = elementsAround(buildRunAdversary());
    const before = elements();

    shown.markHp(shown.entries()[0], 1);
    shown.typeNote(shown.entries()[0], 'Limping');
    shown.saveNote(shown.entries()[0]);
    answerSaves(500);

    expect(elements()).toEqual(before);
    expect(text()).toContain('Not saved: HP');
  });
});
