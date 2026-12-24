import { afterEach, describe, expect, it } from 'vitest';

import { isLookUpKey } from './is-look-up-key';

function press(html: string, init: KeyboardEventInit = {}): boolean {
  document.body.innerHTML = html;
  let answer = false;
  document.addEventListener('keydown', event => (answer = isLookUpKey(event)), { once: true });
  document.querySelector('.here')!.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, ...init }));
  return answer;
}

describe('isLookUpKey', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('is "/", also where that needs the Shift key', () => {
    expect(press('<button class="here"></button>')).toBe(true);
    expect(press('<button class="here"></button>', { shiftKey: true })).toBe(true);
    expect(press('<button class="here"></button>', { key: '?' })).toBe(false);
  });

  it.each(['<input class="here">', '<textarea class="here"></textarea>', '<select class="here"></select>', '<div contenteditable><b class="here"></b></div>'])(
    'is only a character in a field: %s',
    html => expect(press(html)).toBe(false),
  );

  it.each(['ctrlKey', 'metaKey', 'altKey'])('leaves shortcuts of the browser alone: %s', modifier => {
    expect(press('<button class="here"></button>', { [modifier]: true })).toBe(false);
  });

  it('does not wait for a window that closes for the rules', () => {
    expect(press('<button class="here"></button><div aria-modal="true" data-gives-way></div>')).toBe(true);
  });

  it('waits until a dialog is answered', () => {
    expect(press('<button class="here"></button><div aria-modal="true"></div>')).toBe(false);
  });
});
