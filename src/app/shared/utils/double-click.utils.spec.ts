import { describe, expect, it } from 'vitest';

import { clickOnce, clickTwice } from '../testing/clicks';
import { ignoreHeldEnter, isSecondClick } from './double-click.utils';

describe('isSecondClick', () => {
  function buttonWithLog(): { button: HTMLButtonElement; log: boolean[] } {
    const button = document.createElement('button');
    const log: boolean[] = [];
    button.addEventListener('click', event => log.push(isSecondClick(event)));
    return { button, log };
  }

  it.each(['mouse', 'finger'] as const)('knows the second click of a double click by %s', by => {
    const { button, log } = buttonWithLog();

    clickTwice(button, by);
    clickOnce(button);

    expect(log).toEqual([false, true, false]);
  });

  it('counts for each button on its own', () => {
    const [first, second] = [buttonWithLog(), buttonWithLog()];

    clickTwice(first.button, 'finger');
    second.button.click();

    expect([first.log, second.log]).toEqual([[false, true], [false]]);
  });
});

describe('ignoreHeldEnter', () => {
  it.each([
    { name: 'the first Enter', init: { key: 'Enter' }, isIgnored: false },
    { name: 'a held Enter', init: { key: 'Enter', repeat: true }, isIgnored: true },
    { name: 'another held key', init: { key: 'Tab', repeat: true }, isIgnored: false },
  ])('ignores $name: $isIgnored', ({ init, isIgnored }) => {
    const event = new KeyboardEvent('keydown', { ...init, cancelable: true });

    ignoreHeldEnter(event);

    expect(event.defaultPrevented).toBe(isIgnored);
  });
});
