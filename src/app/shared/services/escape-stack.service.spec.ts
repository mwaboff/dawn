import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { EscapeStack } from './escape-stack.service';

describe('EscapeStack', () => {
  let stack: EscapeStack;
  let closed: string[];

  const close = (name: string) => () => void closed.push(name);
  function escape(target: EventTarget = document.body): boolean {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }

  beforeEach(() => {
    stack = TestBed.inject(EscapeStack);
    closed = [];
  });

  it('gives the key to what was opened last, and to one thing only', () => {
    const removeFirst = stack.add(close('first'));
    const removeSecond = stack.add(close('second'));

    expect(escape()).toBe(true);
    removeSecond();
    escape();
    removeFirst();

    expect(closed).toEqual(['second', 'first']);
    expect(escape()).toBe(false);
  });

  it('passes a key that was not wanted on to the one before', () => {
    stack.add(close('first'));
    stack.add(() => false);

    expect(escape()).toBe(true);
    expect(closed).toEqual(['first']);
  });

  it('skips what has nothing to close just now, also when asked what lies in front', () => {
    const first = close('first');
    let isThere = false;
    stack.add(first);
    stack.add(close('second'), () => isThere);

    expect(stack.isCovered(first)).toBe(false);
    escape();
    isThere = true;
    escape();

    expect(closed).toEqual(['first', 'second']);
  });

  it('leaves a key alone that something on the page has used', () => {
    const input = document.createElement('input');
    input.addEventListener('keydown', event => event.preventDefault());
    document.body.append(input);
    stack.add(close('first'));

    escape(input);
    input.remove();

    expect(closed).toEqual([]);
  });

  it.each([
    ['a held key', { repeat: true }],
    ['a key that belongs to an input method', { isComposing: true }],
  ])('closes nothing with %s', (_, how) => {
    stack.add(close('first'));

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...how }));

    expect(closed).toEqual([]);
  });

  it('closes the window in front without the key, and nothing that is no window', () => {
    stack.add(close('stat block'));
    expect(stack.closeWindow()).toBe(false);

    const removeWindow = stack.addWindow(close('window'));
    const removeDialog = stack.addDialog(close('dialog'));
    stack.add(close('another'));
    expect(stack.closeWindow()).toBe(true);
    removeDialog();
    stack.closeWindow();
    removeWindow();

    expect(closed).toEqual(['dialog', 'window']);
    expect(stack.closeWindow()).toBe(false);
  });

  it('keeps a dialog in front of what is opened behind it', () => {
    const dialog = close('dialog');
    const dice = close('dice');
    const remove = stack.addDialog(dialog);
    stack.add(dice);

    escape();
    expect(closed).toEqual(['dialog']);
    expect([stack.isCovered(dialog), stack.isCovered(dice)]).toEqual([false, true]);

    remove();
    expect(stack.isCovered(dice)).toBe(false);
  });
});
