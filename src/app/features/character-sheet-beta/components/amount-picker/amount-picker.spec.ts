import { describe, it, expect, beforeEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { AmountPicker } from './amount-picker';

@Component({
  template: `
    <button class="opener" (click)="open.set(true)">Mark Stress…</button>
    @if (open()) {
      <app-amount-picker
        cardName="Falling Lanterns"
        wording="Mark any number of Stress to drop that many lanterns."
        available="You have some free Stress slots"
        [min]="min()"
        [max]="max()"
        [suggested]="suggested()"
        [confirmLabel]="label"
        (chosen)="onChosen($event)"
        (cancelled)="onCancelled()"
      />
    }
  `,
  imports: [AmountPicker],
})
class TestHost {
  readonly open = signal(false);
  readonly min = signal(1);
  readonly max = signal(6);
  readonly suggested = signal(3);
  readonly label = (amount: number): string => `Mark ${amount} Stress and roll ${amount}d20`;
  readonly results: (number | 'cancelled')[] = [];

  onChosen(amount: number): void {
    this.results.push(amount);
    this.open.set(false);
  }

  onCancelled(): void {
    this.results.push('cancelled');
    this.open.set(false);
  }
}

describe('AmountPicker', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;
  let el: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  function open(range: { min?: number; max: number; suggested?: number }): void {
    host.min.set(range.min ?? 1);
    host.max.set(range.max);
    host.suggested.set(range.suggested ?? 1);
    const opener = el.querySelector<HTMLButtonElement>('.opener')!;
    opener.focus();
    opener.click();
    fixture.detectChanges();
  }

  const radios = (): HTMLInputElement[] => Array.from(el.querySelectorAll('input[type="radio"]'));
  const slider = (): HTMLInputElement | null => el.querySelector('input[type="range"]');
  const confirmButton = (): HTMLButtonElement | null => el.querySelector('.dialog-btn--submit');
  const cancelButton = (): HTMLButtonElement => el.querySelector('.dialog-btn--cancel')!;
  const step = (name: string): HTMLButtonElement => el.querySelector(`[aria-label="${name}"]`)!;

  function click(target: HTMLElement): void {
    target.click();
    fixture.detectChanges();
  }

  function press(target: HTMLElement, key: string, repeat = false): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  it('shows the card name, its wording and what the character has', () => {
    open({ max: 6 });

    expect(el.querySelector('.dialog-title')?.textContent).toBe('Falling Lanterns');
    // Not in quotation marks, because it isn't always the printed text.
    expect(el.querySelector('.amount-picker__wording')?.innerHTML).toBe('Mark any number of Stress to drop that many lanterns.');
    expect(el.querySelector('.amount-picker__available')?.textContent).toBe('You have some free Stress slots');
  });

  it('chooses the suggested number with one press of the main button', () => {
    open({ max: 6, suggested: 3 });

    click(confirmButton()!);

    expect(host.results).toEqual([3]);
  });

  it('says on the main button what the chosen number will do', () => {
    open({ max: 6, suggested: 3 });
    expect(confirmButton()?.textContent).toBe('Mark 3 Stress and roll 3d20');

    click(radios()[4]);

    expect(confirmButton()?.textContent).toBe('Mark 5 Stress and roll 5d20');
  });

  it.each([
    { suggested: 9, expected: 4 },
    { suggested: 0, expected: 2 },
  ])('moves a suggestion of $suggested into the range 2 to 4', ({ suggested, expected }) => {
    open({ min: 2, max: 4, suggested });

    click(confirmButton()!);

    expect(host.results).toEqual([expected]);
  });

  describe('number buttons', () => {
    it('offers every number up to a range of twelve', () => {
      open({ max: 12 });

      expect(radios().map(radio => radio.value)).toEqual(
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'],
      );
      expect(slider()).toBeNull();
    });

    it('starts at the minimum', () => {
      open({ min: 2, max: 4 });

      expect(radios().map(radio => radio.value)).toEqual(['2', '3', '4']);
    });

    it.each([
      { max: 4, wide: '4', narrow: '4' },
      { max: 6, wide: '6', narrow: '3' },
      { max: 7, wide: '4', narrow: '4' },
      { max: 12, wide: '6', narrow: '4' },
    ])('splits $max numbers into even rows', ({ max, wide, narrow }) => {
      open({ max });

      const style = el.querySelector<HTMLElement>('.amount-picker__numbers')!.style;
      expect(style.getPropertyValue('--columns')).toBe(wide);
      expect(style.getPropertyValue('--columns-narrow')).toBe(narrow);
    });

    it('names the group and describes it with what the character has', () => {
      open({ max: 6 });

      const group = el.querySelector('[role="radiogroup"]')!;
      const textOf = (attribute: string) => el.querySelector(`#${group.getAttribute(attribute)}`)?.textContent;
      expect(textOf('aria-labelledby')).toBe('How many?');
      expect(textOf('aria-describedby')).toBe('You have some free Stress slots');
    });
  });

  describe('slider', () => {
    it('replaces the buttons above twelve numbers', () => {
      open({ max: 20, suggested: 8 });

      expect(radios()).toEqual([]);
      expect(slider()?.min).toBe('1');
      expect(slider()?.max).toBe('20');
      expect(slider()?.value).toBe('8');
    });

    it('opens on a suggestion above 100, the most a slider allows by default', () => {
      open({ max: 150, suggested: 140 });

      expect(slider()?.value).toBe('140');
    });

    it('chooses the number it is moved to', () => {
      open({ max: 20 });

      slider()!.value = '14';
      slider()!.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      click(confirmButton()!);

      expect(host.results).toEqual([14]);
    });

    it('moves by one with the minus and plus buttons', () => {
      open({ max: 20, suggested: 8 });

      click(step('One more'));
      click(step('One more'));
      click(step('One fewer'));

      expect(slider()?.value).toBe('9');
      expect(el.querySelector('.amount-picker__value')?.textContent).toBe('9');
    });

    it.each([
      { suggested: 1, name: 'One fewer' },
      { suggested: 20, name: 'One more' },
    ])('stops "$name" at $suggested', ({ suggested, name }) => {
      open({ max: 20, suggested });

      expect(step(name).getAttribute('aria-disabled')).toBe('true');
      click(step(name));

      expect(slider()?.value).toBe(String(suggested));
    });
  });

  it('asks nothing when only one number is possible', () => {
    open({ max: 1 });

    expect(radios()).toEqual([]);
    expect(slider()).toBeNull();
    expect(confirmButton()?.textContent).toBe('Mark 1 Stress and roll 1d20');
  });

  it.each([
    { min: 1, max: 0 },
    { min: 0, max: 0 },
    { min: 3, max: 2 },
  ])('offers only Close when the range is $min to $max', ({ min, max }) => {
    open({ min, max });

    expect(el.querySelector('.amount-picker__shortfall')?.textContent).toBe('That isn’t enough to use this card.');
    expect(confirmButton()).toBeNull();
    expect(cancelButton().textContent?.trim()).toBe('Close');
  });

  describe('keyboard and screen reader', () => {
    it('opens on the suggested number', () => {
      open({ max: 6, suggested: 3 });

      expect(document.activeElement).toBe(radios()[2]);
    });

    it('opens on the slider above twelve numbers', () => {
      open({ max: 20 });

      expect(document.activeElement).toBe(slider());
    });

    it('opens on the main button when only one number is possible', async () => {
      open({ max: 1 });
      await fixture.whenStable();

      expect(document.activeElement).toBe(confirmButton());
    });

    it.each([6, 20])('confirms with Enter from the number when the maximum is %i', max => {
      open({ max, suggested: 5 });

      press(document.activeElement as HTMLElement, 'Enter');

      expect(host.results).toEqual([5]);
    });

    it.each([6, 20])('does not confirm from the number while Enter is held, maximum %i', max => {
      open({ max, suggested: 5 });

      press(document.activeElement as HTMLElement, 'Enter', true);

      expect(host.results).toEqual([]);
    });

    it('stops a held Enter from pressing the main button', () => {
      open({ max: 1 });

      expect(press(confirmButton()!, 'Enter', true).defaultPrevented).toBe(true);
    });

    it('lets a single Enter press the main button', () => {
      open({ max: 1 });

      expect(press(confirmButton()!, 'Enter').defaultPrevented).toBe(false);
    });

    it('cancels with Escape and returns focus to the button that opened it', () => {
      open({ max: 6 });

      press(document.activeElement as HTMLElement, 'Escape');

      expect(host.results).toEqual(['cancelled']);
      expect(document.activeElement).toBe(el.querySelector('.opener'));
    });

    it('announces what the chosen number will do', () => {
      open({ max: 6 });

      click(radios()[1]);

      expect(el.querySelector('[aria-live="polite"]')?.textContent).toBe('Mark 2 Stress and roll 2d20');
    });
  });

  it('cancels from the Cancel button', () => {
    open({ max: 6 });

    click(cancelButton());

    expect(host.results).toEqual(['cancelled']);
  });

  it('cancels from the backdrop', () => {
    open({ max: 6 });

    click(el.querySelector<HTMLElement>('.dialog-backdrop')!);

    expect(host.results).toEqual(['cancelled']);
  });
});
