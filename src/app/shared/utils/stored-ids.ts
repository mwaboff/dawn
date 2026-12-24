import { Signal, signal } from '@angular/core';

const KEY_PREFIX = 'oh-sheet:';

export interface StoredIdsOptions {
  /** The key without its prefix, e.g. `pinned-rules`. */
  readonly storageKey: string;
  readonly isBrowser: boolean;
}

export interface StoredIds {
  /** The saved ids, in order. `null` if nothing usable is saved, which is not the same as an empty list. */
  readonly ids: Signal<readonly string[] | null>;
  save(ids: readonly string[]): void;
  /** Goes back to nothing saved. */
  clear(): void;
}

/**
 * A short list of ids kept on this device, such as pinned topics or the order of tabs.
 *
 * Every read and write is guarded: the server has no `localStorage`, a browser can refuse to write, and a
 * damaged value must not blank the page.
 */
export function createStoredIds({ storageKey, isBrowser }: StoredIdsOptions): StoredIds {
  const key = KEY_PREFIX + storageKey;

  function read(): readonly string[] | null {
    if (!isBrowser) return null;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      return Array.isArray(saved) && saved.every(id => typeof id === 'string') ? saved : null;
    } catch {
      return null;
    }
  }

  function write(change: () => void): void {
    if (!isBrowser) return;
    try {
      change();
    } catch {
      /* Storage is full or blocked. The list still works until the page is closed. */
    }
  }

  const ids = signal(read());
  return {
    ids: ids.asReadonly(),
    save(next) {
      ids.set(next);
      write(() => localStorage.setItem(key, JSON.stringify(next)));
    },
    clear() {
      ids.set(null);
      write(() => localStorage.removeItem(key));
    },
  };
}

/**
 * Puts items in the user's saved order. Saved ids that no longer exist are dropped. Items that are not
 * saved, because they were added later, go before the first item that follows them by default, rather than
 * all to the end.
 *
 * @param items in their default order
 */
export function mergeOrder<T extends { readonly id: string }>(
  items: readonly T[],
  savedIds: readonly string[],
): readonly T[] {
  const byId = new Map(items.map(item => [item.id, item]));
  const result = [...new Set(savedIds)].flatMap(id => byId.get(id) ?? []);
  const placed = new Set(result);

  items.forEach((item, index) => {
    if (placed.has(item)) return;
    const following = new Set(items.slice(index + 1));
    const at = result.findIndex(other => following.has(other));
    result.splice(at === -1 ? result.length : at, 0, item);
    placed.add(item);
  });
  return result;
}
