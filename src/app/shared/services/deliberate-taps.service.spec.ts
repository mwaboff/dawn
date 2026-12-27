import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { clickAgain, clickOnce } from '../testing/clicks';
import { DeliberateTaps } from './deliberate-taps.service';

describe('DeliberateTaps', () => {
  let place: HTMLElement;
  let meant: boolean[];
  let taps: DeliberateTaps;
  const [list, first, second, other] = ['.list', '.first', '.second', '.other'].map(selector => () => place.querySelector(selector)!);

  beforeEach(() => {
    taps = TestBed.inject(DeliberateTaps);
    meant = [];
    place = document.createElement('div');
    place.innerHTML = '<div class="list"><button class="first"></button><button class="second"></button></div><button class="other"></button>';
    document.body.append(place);
    [first(), second()].forEach(button => button.addEventListener('click', event => meant.push(taps.isMeant(event as MouseEvent, list()))));
  });

  afterEach(() => place.remove());

  it.each(['mouse', 'finger'] as const)('takes the second tap of two for none, with a %s', by => {
    clickOnce(first());
    clickAgain(first(), by);
    clickOnce(first());

    expect(meant).toEqual([true, false, true]);
  });

  it('takes a tap right after one elsewhere for none, unless both are in the same list', () => {
    clickOnce(other());
    clickAgain(first(), 'finger');
    expect(meant).toEqual([false]);

    clickOnce(first());
    clickAgain(second(), 'finger');
    expect(meant).toEqual([false, true, true]);
  });
});
