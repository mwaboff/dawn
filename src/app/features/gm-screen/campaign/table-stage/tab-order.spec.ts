import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { STAGE_TABS } from './stage-tab.model';
import { createTabOrder } from './tab-order';

const create = () => createTabOrder({ tabs: STAGE_TABS, name: 'test', isBrowser: true });
const ids = (order = create()) => order.tabs().map(tab => tab.id);

describe('createTabOrder', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('starts in the first order, on its first tab', () => {
    expect(ids()).toEqual(['journal', 'rules', 'fight']);
    expect(create().opensOn()).toBe('journal');
  });

  it('keeps the order and the tab used last for the next visit', () => {
    create().move({ id: 'fight', before: 'journal' });
    create().use('rules');

    expect(ids()).toEqual(['fight', 'journal', 'rules']);
    expect(create().opensOn()).toBe('rules');
  });

  it('moves a tab to the end', () => {
    const order = create();
    order.move({ id: 'journal', before: null });

    expect(ids(order)).toEqual(['rules', 'fight', 'journal']);
  });

  it('opens the first tab in the GM\'s order if the one used last is gone', () => {
    create().move({ id: 'fight', before: 'journal' });
    localStorage.setItem('oh-sheet:test-last', '["party"]');

    expect(create().opensOn()).toBe('fight');
  });

  it.each(['{not json', '"journal"', '{"order":["fight"]}', '[3]', '["party","countdowns"]'])(
    'falls back to the first order if what is saved is damaged or old: %s',
    value => {
      localStorage.setItem('oh-sheet:test-order', value);
      localStorage.setItem('oh-sheet:test-last', value);

      expect(ids()).toEqual(['journal', 'rules', 'fight']);
      expect(create().opensOn()).toBe('journal');
    },
  );

  it('puts a tab that was added later in its first place', () => {
    localStorage.setItem('oh-sheet:test-order', '["fight","journal"]');

    expect(ids()).toEqual(['rules', 'fight', 'journal']);
  });

  it('works until the page is closed if the browser blocks the storage', () => {
    for (const name of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, name).mockImplementation(() => {
        throw new DOMException('SecurityError');
      });
    }
    const order = create();
    order.move({ id: 'fight', before: 'journal' });
    order.use('rules');

    expect(ids(order)).toEqual(['fight', 'journal', 'rules']);
    expect(order.opensOn()).toBe('rules');
  });

  it('keeps a move made in another browser tab', () => {
    const [here, there] = [create(), create()];
    there.move({ id: 'fight', before: 'journal' });
    here.move({ id: 'rules', before: 'journal' });

    expect(ids()).toEqual(['fight', 'rules', 'journal']);
  });

  it('knows whether the order is the first one', () => {
    const order = create();
    expect(order.isChanged()).toBe(false);
    order.move({ id: 'fight', before: 'journal' });
    expect(order.isChanged()).toBe(true);
    order.move({ id: 'fight', before: null });
    expect(order.isChanged()).toBe(false);
  });

  it('forgets the order on reset', () => {
    const order = create();
    order.move({ id: 'fight', before: 'journal' });
    order.reset();

    expect(ids(order)).toEqual(['journal', 'rules', 'fight']);
    expect(localStorage.getItem('oh-sheet:test-order')).toBeNull();
  });
});
