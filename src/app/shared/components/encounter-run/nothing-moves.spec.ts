import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';

import { EncounterRunAdversaryResponse } from '../../models/encounter-run-api.model';
import { buildMinions, buildRunAdversary, buildStatBlock } from '../../testing/build-fight';
import { openFight } from '../../testing/open-fight';
import { RunRoster } from './components/run-roster/run-roster';
import { RunStage } from './components/run-stage/run-stage';
import { RunTurn } from './components/run-turn/run-turn';

/** These have a size of their own, or lie over the rest. Whatever a mark brings up belongs in one of them. */
const FIXED_PLACES = '.row__top, .block__problem, .note__head, app-run-spotlight, .attack__result, .turn__end';

/**
 * A GM clicks fast, so nothing may move under the next click. There is no layout in a spec, but an element
 * that a mark adds or takes away anywhere else is what would move the circles below it.
 */
describe('a mark', () => {
  function elementsAround(...adversaries: EncounterRunAdversaryResponse[]) {
    const { shown, answerSaves } = openFight(adversaries);
    const fixtures = [TestBed.createComponent(RunRoster), TestBed.createComponent(RunStage), TestBed.createComponent(RunTurn)];
    fixtures.forEach(({ componentRef }) => componentRef.setInput('fight', shown));
    const elements = () => fixtures.flatMap(fixture => {
      fixture.detectChanges();
      const all: HTMLElement[] = [...fixture.nativeElement.querySelectorAll('*')];
      return all.filter(element => !element.closest(FIXED_PLACES)).map(({ localName, classList }) => `${localName}.${[...classList].find(name => !name.startsWith('is-')) ?? ''}`);
    });
    const press = (selector: string) => fixtures.flatMap(({ nativeElement }) => [...nativeElement.querySelectorAll(selector)])[0].click();
    return { shown, answerSaves, elements, press, text: () => fixtures.map(({ nativeElement }) => nativeElement.textContent).join() };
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
    expect(shown.entries()[0].conditions).toEqual(['Vulnerable']);
    answerSaves();
  });

  it('that pays the last Stress for a spotlight adds nothing outside them', () => {
    const adversary = buildStatBlock({ features: [{ name: 'Dive', description: 'Mark 2 Stress to spotlight the Warden.' }] });
    const { shown, answerSaves, elements, press, text } = elementsAround(buildRunAdversary({ adversary }));
    const before = elements();

    press('app-run-costs button');

    expect(elements()).toEqual(before);
    expect(shown.entries()[0]).toMatchObject({ hasFullStress: true, spotlightsTaken: 1 });
    expect(text()).toContain('Acted');
    answerSaves(500);
    expect(elements()).toEqual(before);
    expect(text()).toContain('Not saved: 2 changes');
  });

  it.each(['.spotlight__button', '.spotlight__back', '.turn__end', '.attack__group button', '.attack__damage button'])('or a click on %s adds nothing outside them', selector => {
    const adversary = buildStatBlock({ weaponName: 'Oars', attackModifier: 1, damage: { damageType: 'PHYSICAL', notation: '2d6+3 phy' } });
    const { answerSaves, elements, press } = elementsAround(buildRunAdversary({ adversary, spotlightsTaken: 1 }));
    const before = elements();

    press(selector);

    expect(elements()).toEqual(before);
    answerSaves();
  });

  it('that weakens a Horde adds nothing outside them', () => {
    const adversary = buildStatBlock({ weaponName: 'Oars', damage: { damageType: 'PHYSICAL', notation: '2d6+3 phy' }, features: [{ name: 'Horde (1d6+1)' }] });
    const { shown, answerSaves, elements, text } = elementsAround(buildRunAdversary({ adversary, hitPointMax: 4 }));
    const before = elements();

    shown.markHp(shown.entries()[0], 2);

    expect(elements()).toEqual(before);
    expect(text()).toContain('Weakened, was 2d6+3 physical');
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
