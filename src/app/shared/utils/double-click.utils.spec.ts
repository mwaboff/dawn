import { describe, expect, it } from 'vitest';

import { clickOnce, clickTwice } from '../testing/clicks';
import { isSecondClick } from './double-click.utils';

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
