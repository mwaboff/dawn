import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureActionResponse } from '../../../../shared/models/feature-action-api.model';
import { ActionPress, ActionSheet, ActionSource, SheetUpdate } from '../../models/card-action.model';
import {
  action,
  clear,
  damage,
  gain,
  modify,
  roll,
  saved,
  sheet,
  source,
  spend,
} from '../../utils/actions/testing/action-fixtures';
import { FeatureActions } from './feature-actions';

interface Setup {
  card?: Partial<ActionSource>;
  stats?: Partial<ActionSheet>;
  canEdit?: boolean;
  showName?: boolean;
}

describe('FeatureActions', () => {
  let fixture: ComponentFixture<FeatureActions>;
  let presses: ActionPress[];
  let corrections: SheetUpdate[];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [FeatureActions] });
    presses = [];
    corrections = [];
  });

  function draw(
    actions: FeatureActionResponse | FeatureActionResponse[],
    { card, stats, canEdit = true, showName = false }: Setup = {},
  ): HTMLElement {
    fixture = TestBed.createComponent(FeatureActions);
    fixture.componentRef.setInput('source', source(actions, card));
    fixture.componentRef.setInput('sheet', sheet(stats));
    fixture.componentRef.setInput('canEdit', canEdit);
    fixture.componentRef.setInput('showName', showName);
    fixture.componentInstance.pressed.subscribe(press => presses.push(press));
    fixture.componentInstance.corrected.subscribe(update => corrections.push(update));
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  const chips = () => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.action-chip'));
  const chipTexts = () => chips().map(chip => chip.textContent!.trim());
  const find = <T extends HTMLElement>(selector: string) => fixture.nativeElement.querySelector(selector) as T;

  it('draws the buttons of every action in order', () => {
    draw([
      action([spend('HOPE'), roll('SPELLCAST')]),
      action([damage({ diceType: 'D8' })], { id: 42 }),
    ]);

    expect(chipTexts()).toEqual(['Spend 1 Hope', 'Cast', 'Bonus damage (2d8)']);
  });

  it('emits the button that was pressed', () => {
    draw(action([spend('HOPE'), roll('SPELLCAST')]));

    chips()[1].click();

    expect(presses.map(({ button, choice }) => [button.text, choice])).toEqual([['Cast', { advantage: undefined }]]);
  });

  describe('pressed twice', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it.each([
      { name: 'counts an accidental double press once', gap: 300, count: 1 },
      { name: 'counts a second press that was meant', gap: 450, count: 2 },
    ])('$name', ({ gap, count }) => {
      draw(action([spend('HOPE')]));

      chips()[0].click();
      vi.advanceTimersByTime(gap);
      chips()[0].click();

      expect(presses).toHaveLength(count);
    });

    it('counts quick presses on two different buttons', () => {
      draw(action([spend('HOPE'), roll('SPELLCAST')]));

      chips().forEach(chip => chip.click());

      expect(presses).toHaveLength(2);
    });
  });

  it('shows a die only on buttons that roll', () => {
    draw(action([spend('HOPE'), clear('STRESS', '1d4')]));

    expect(chips().map(chip => chip.querySelector('app-die-shape') !== null)).toEqual([false, true]);
  });

  it('offers the Advantage menu only where advantage counts', () => {
    draw(action([roll('SPELLCAST'), damage({ diceType: 'D8' })]));

    expect(chips().map(chip => chip.getAttribute('aria-haspopup'))).toEqual(['menu', null]);
  });

  it('puts "or" between the options of a choice', () => {
    const element = draw(action([
      clear('STRESS', 1, { choiceGroup: 'a', choiceOption: 'STRESS' }),
      clear('HIT_POINT', 1, { choiceGroup: 'a', choiceOption: 'HP' }),
    ]));

    expect(element.textContent!.replace(/\s+/g, ' ').trim()).toBe('Clear 1 Stress or Clear 1 HP');
  });

  it('names the feature only when asked', () => {
    draw(action([spend('HOPE')]), { showName: true });
    expect(find('.feature-actions__name').textContent).toBe('Lantern Wall');

    draw(action([spend('HOPE')]));
    expect(find('.feature-actions__name')).toBeNull();
  });

  it('ignores a held Enter', () => {
    draw(action([spend('HOPE')]));
    const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });

    chips()[0].dispatchEvent(held);

    expect(held.defaultPrevented).toBe(true);
  });

  describe('a button that can’t be used', () => {
    beforeEach(() => draw(action([spend('HOPE')]), { stats: { hopeMarked: 0 } }));

    it('does nothing when pressed', () => {
      chips()[0].click();

      expect(presses).toEqual([]);
    });

    it('can still be reached, and says why', () => {
      const [chip] = chips();

      expect(chip.disabled).toBe(false);
      expect(chip.getAttribute('aria-disabled')).toBe('true');
      expect(find(`#${chip.getAttribute('aria-describedby')}`).textContent).toBe('Needs 1 Hope');
    });

    it('shows the reason when pressed and hides it when the pointer leaves', () => {
      chips()[0].click();
      fixture.detectChanges();
      expect(document.querySelector('.reason-tip')?.textContent).toBe('Needs 1 Hope');

      find('app-reason-tip').dispatchEvent(new MouseEvent('mouseleave'));
      fixture.detectChanges();
      expect(document.querySelector('.reason-tip')).toBeNull();
    });

    it('hides the reason on Escape, wherever the focus is', () => {
      chips()[0].click();
      fixture.detectChanges();

      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges();

      expect(document.querySelector('.reason-tip')).toBeNull();
    });

    it('shows the reason beside the button even when that scrolls off the screen', () => {
      const button = vi.spyOn(find('app-reason-tip'), 'getBoundingClientRect');
      const scrollButtonTo = (top: number) => {
        button.mockReturnValue(new DOMRect(100, top, 80, 44));
        document.dispatchEvent(new Event('scroll'));
      };
      /** The reason's edge next to the button. The test page has no height, so `bottom` counts up from its top. */
      const nearEdge = () => {
        const { top, bottom } = document.querySelector<HTMLElement>('.cdk-overlay-pane')!.style;
        return top ? parseFloat(top) : -parseFloat(bottom);
      };
      scrollButtonTo(300);
      chips()[0].click();
      fixture.detectChanges();

      scrollButtonTo(-200);

      expect(nearEdge()).toBe(-200);
    });
  });

  it('does not show a reason right after the press that made it unavailable', () => {
    draw(action([spend('HOPE')]), { stats: { hopeMarked: 1 } });

    chips()[0].click();
    fixture.componentRef.setInput('sheet', sheet({ hopeMarked: 0 }));
    fixture.detectChanges();

    expect(chips()[0].getAttribute('aria-disabled')).toBe('true');
    expect(document.querySelector('.reason-tip')).toBeNull();
  });

  describe('limited uses', () => {
    const limited = (usesMax: number) => action([spend('HOPE')], { usesMax, resetCadence: 'ANY_REST' });
    const boxes = () => Array.from<HTMLInputElement>(fixture.nativeElement.querySelectorAll('input[type=checkbox]'));

    it('can be marked and unmarked by hand', () => {
      draw(limited(1));
      boxes()[0].click();

      draw(limited(1), { card: { states: [saved({ used: 1 })] } });
      expect(boxes()[0].checked).toBe(true);
      boxes()[0].click();

      expect(corrections.map(update => update.featureActionStates?.[0].used)).toEqual([1, 0]);
    });

    it('can be marked by pressing the words', () => {
      draw(limited(1));

      find<HTMLLabelElement>('label').click();

      expect(corrections).toHaveLength(1);
    });

    it('shows a box for each use', () => {
      draw(limited(3), { card: { states: [saved({ used: 2 })] } });

      expect(boxes().map(({ checked }) => checked)).toEqual([true, true, false]);
      expect(find('label').textContent).toBe('3 times per rest');
    });
  });

  describe('tokens', () => {
    const steps = () => Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.token-counter__step'));

    it('can be corrected with minus and plus', () => {
      draw(action([gain('TOKEN')]), { card: { tokens: 3 } });
      expect(find('.token-counter__count').textContent).toBe('3');

      steps().forEach(step => step.click());

      expect(corrections.map(update => update.cardTokens?.[0].tokens)).toEqual([2, 4]);
    });

    it('are read out when they change', () => {
      draw(action([gain('TOKEN')]), { card: { tokens: 3 } });

      expect(find('app-token-counter [aria-live=polite]').textContent).toBe('Tokens: 3');
    });

    it('stop at 0', () => {
      draw(action([gain('TOKEN')]));

      steps()[0].click();

      expect(steps()[0].getAttribute('aria-disabled')).toBe('true');
      expect(corrections).toEqual([]);
    });

    it('are named for what they count', () => {
      draw(action([gain('COUNTDOWN_TICK', 8)]));

      expect(find('app-token-counter').getAttribute('aria-label')).toBe('Countdown');
    });
  });

  describe('the effect switch', () => {
    const effect = action([spend('HOPE')], { actionType: 'TOGGLE' });
    const toggle = () => find<HTMLButtonElement>('[role=switch]');

    it.each([true, false])('shows whether the effect is on and flips it (%s)', active => {
      draw(effect, { card: { states: [saved({ active })] } });
      expect(toggle().getAttribute('aria-checked')).toBe(`${active}`);
      expect(toggle().textContent).toBe(active ? 'On' : 'Off');

      toggle().click();

      expect(corrections).toEqual([{ featureActionStates: [{ cardId: 7, actionId: 41, active: !active }] }]);
    });

    const surge = action([modify({ target: 'EVASION', operation: 'ADD', value: 1 })], { actionType: 'TOGGLE', usesMax: 1 });

    it('is named after its action, or after the feature when that has no label', () => {
      draw([effect, action([spend('HOPE')], { id: 42, label: 'Riding', actionType: 'TOGGLE' })]);

      const switches = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('[role=switch]'));
      expect(switches.map(element => element.getAttribute('aria-label'))).toEqual(['Lantern Wall', 'Riding']);
    });

    it('can be switched off after its only use is spent', () => {
      draw(surge, { card: { states: [saved({ used: 1, active: true })] } });

      toggle().click();

      expect(toggle().getAttribute('aria-disabled')).toBeNull();
      expect(corrections).toEqual([{ featureActionStates: [{ cardId: 7, actionId: 41, active: false }] }]);
    });

    it('stays off when its use is spent', () => {
      draw(surge, { card: { states: [saved({ used: 1 })] } });

      toggle().click();

      expect(toggle().getAttribute('aria-disabled')).toBe('true');
      expect(corrections).toEqual([]);
    });
  });

  it('labels an effect that gives advantage', () => {
    draw(action([modify({ target: 'ADVANTAGE', operation: 'ADD', value: 1 })], { actionType: 'PASSIVE' }));

    expect(find('.feature-actions__tag').textContent).toBe('Advantage');
  });

  it('says what the loadout is missing instead of showing buttons', () => {
    draw(action([spend('HOPE')], { synergyGate: { domainId: 2, domain: 'Ember', minCount: 4 } }));

    expect(chips()).toEqual([]);
    expect(find('.feature-actions__notice').textContent).toBe('Needs 4 Ember cards equipped. You have 2.');
  });

  it('offers only the rolls to someone who does not own the sheet', () => {
    const element = draw(
      action([spend('HOPE'), roll('SPELLCAST'), gain('TOKEN'), damage({ diceType: 'D8' })], { actionType: 'TOGGLE', usesMax: 1 }),
      { canEdit: false },
    );

    expect(chipTexts()).toEqual(['Cast', 'Bonus damage (2d8)']);
    expect(element.querySelector('[role=switch], input, app-token-counter')).toBeNull();
  });
});
