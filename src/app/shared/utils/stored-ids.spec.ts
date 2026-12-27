import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStoredIds, mergeOrder } from './stored-ids';

const KEY = 'oh-sheet:pins';
const create = (isBrowser = true) => createStoredIds({ storageKey: 'pins', isBrowser });

describe('createStoredIds', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('keeps the ids in order for the next visit', () => {
    create().update(() => ['b', 'a']);

    expect(create().ids()).toEqual(['b', 'a']);
    expect(localStorage.getItem(KEY)).toBe('["b","a"]');
  });

  it('keeps them for this browser tab only, if that is asked for', () => {
    const forThisTab = () => createStoredIds({ storageKey: 'pins', isBrowser: true, forThisTab: true });
    forThisTab().update(() => ['a']);

    expect(forThisTab().ids()).toEqual(['a']);
    expect(create().ids()).toBeNull();
    sessionStorage.clear();
  });

  it('tells an empty list from nothing saved', () => {
    expect(create().ids()).toBeNull();
    create().update(() => []);

    expect(create().ids()).toEqual([]);
  });

  it.each(['{not json', '"a string"', '{"a":1}', '["a",3]', 'null', ''])('has nothing saved if the value is damaged: %s', value => {
    localStorage.setItem(KEY, value);

    expect(create().ids()).toBeNull();
  });

  it('keeps what another browser tab saved in the meantime', () => {
    const [here, there] = [create(), create()];
    const add = (id: string) => (ids: readonly string[] | null) => [...(ids ?? []), id];
    here.update(add('a'));
    there.update(add('b'));
    here.update(add('c'));

    expect(here.ids()).toEqual(['a', 'b', 'c']);
    expect(create().ids()).toEqual(['a', 'b', 'c']);
  });

  it('goes back to nothing saved', () => {
    const stored = create();
    stored.update(() => ['a']);
    stored.clear();

    expect(stored.ids()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('still works on this page if the browser refuses to write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError');
    });
    const stored = create();
    stored.update(() => ['a']);
    stored.update(ids => [...ids!, 'b']);

    expect(stored.ids()).toEqual(['a', 'b']);
  });

  it('never touches the storage on the server', () => {
    const spies = (['getItem', 'setItem', 'removeItem'] as const).map(name => vi.spyOn(Storage.prototype, name));
    const stored = create(false);
    stored.update(() => ['a']);
    stored.clear();

    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('mergeOrder', () => {
  const items = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  const merged = (savedIds: readonly string[]) => mergeOrder(items, savedIds).map(({ id }) => id).join('');

  it('uses the default order when nothing is saved', () => {
    expect(merged([])).toBe('abcd');
  });

  it('uses the saved order', () => {
    expect(merged(['d', 'b', 'a', 'c'])).toBe('dbac');
  });

  it('drops ids that no longer exist or are there twice', () => {
    expect(merged(['d', 'gone', 'c', 'd', 'b', 'a'])).toBe('dcba');
  });

  it('puts an item that was added later before the one that follows it by default', () => {
    expect(merged(['a', 'c', 'd'])).toBe('abcd');
    expect(merged(['d', 'c', 'a'])).toBe('bdca');
  });

  it('puts an item that nothing follows at the end', () => {
    expect(merged(['c', 'b', 'a'])).toBe('cbad');
  });
});
