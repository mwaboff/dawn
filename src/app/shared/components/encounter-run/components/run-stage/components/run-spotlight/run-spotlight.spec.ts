import { afterEach, describe, expect, it } from 'vitest';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { EncounterRunAdversaryResponse, EncounterRunResponse } from '../../../../../../models/encounter-run-api.model';
import { buildRunAdversary, buildStatBlock } from '../../../../../../testing/build-fight';
import { clickOnce, clickTwice } from '../../../../../../testing/clicks';
import { openFight } from '../../../../../../testing/open-fight';
import { RunSpotlight } from './run-spotlight';

describe('RunSpotlight', () => {
  let fixture: ComponentFixture<RunSpotlight>;
  let opened: ReturnType<typeof openFight>;
  const page = (): HTMLElement => fixture.nativeElement;
  const button = () => page().querySelector<HTMLButtonElement>('.spotlight__button');
  const back = () => page().querySelector<HTMLButtonElement>('.spotlight__back');

  async function press(element: HTMLButtonElement, act = clickOnce): Promise<void> {
    element.focus();
    act(element);
    fixture.componentRef.setInput('entry', opened.shown.entries()[0]);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function show(fear: number, row: Partial<EncounterRunAdversaryResponse> = {}, overrides: Partial<EncounterRunResponse> = {}): void {
    const counter = signal(fear);
    const setFear = (value: number) => {
      counter.set(value);
      return { isDropped: signal(false) };
    };
    const adversary = buildStatBlock({ features: [{ name: 'Relentless (2)' }] });
    opened = openFight([buildRunAdversary({ adversary, ...row })], { campaignId: 7, ...overrides }, { fear: counter, fearFailed: signal(false), setFear });
    fixture = TestBed.createComponent(RunSpotlight);
    fixture.componentRef.setInput('fight', opened.shown);
    fixture.componentRef.setInput('entry', opened.shown.entries()[0]);
    fixture.detectChanges();
    document.body.append(page());
  }

  afterEach(() => {
    opened.answerSaves();
    fixture.destroy();
  });

  it('says what the next spotlight costs, also when there is no Fear for it, and forbids none', async () => {
    show(1);
    const texts = [button()!.textContent];
    for (let spotlight = 0; spotlight < 3; spotlight++) {
      await press(button()!);
      texts.push(`${button()!.textContent}, ${page().querySelector('.spotlight__state')!.textContent}`);
    }

    expect(texts).toEqual(['Spotlight', 'Spotlight for 1 Fear, Acted 1 of 2', 'Spotlight, no Fear, Acted 2 of 2', 'Spotlight, no Fear, Acted 3 of 2']);
  });

  it.each(['mouse', 'finger'] as const)('takes one spotlight with a double click by %s', async by => {
    show(5);

    await press(button()!, target => clickTwice(target, by));

    expect([page().querySelector('.spotlight__state')!.textContent, button()!.textContent]).toEqual(['Acted 1 of 2', 'Spotlight for 1 Fear']);
  });

  it('lets a held Enter go by', () => {
    show(5);
    const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, cancelable: true });

    button()!.dispatchEvent(held);

    expect(held.defaultPrevented).toBe(true);
  });

  it('says the cost in a fight without a Fear counter, which it cannot pay', () => {
    show(5, { spotlightsTaken: 1 }, { campaignId: undefined });

    expect(button()!.textContent).toBe('Spotlight (1 Fear)');
    expect(button()!.classList.contains('is-paid')).toBe(false);
  });

  it('takes back one at a time, says what comes back, and leaves the focus where the GM can go on', async () => {
    show(5);
    await press(button()!);
    await press(button()!);
    expect(back()!.title).toBe('Take back the spotlight of Marsh Warden, and 1 Fear');
    expect(back()!.textContent!.trim().replace(/\s+/g, ' ')).toBe('Take back and 1 Fear');

    await press(back()!);
    expect(back()!.title).toBe('Take back the spotlight of Marsh Warden');
    expect(back()!.textContent!.trim()).toBe('Take back');
    expect(document.activeElement).toBe(back());
    await press(back()!);

    expect(back()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('leaves only the way back for one that is defeated, and nothing after the fight', () => {
    show(5, { spotlightsTaken: 1, isDefeated: true });
    expect([button(), !!back()]).toEqual([null, true]);
    fixture.destroy();
    TestBed.resetTestingModule();

    show(5, { spotlightsTaken: 1 }, { status: 'COMPLETED' });
    expect(page().textContent!.trim()).toBe('');
  });
});
