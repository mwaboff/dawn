import { Signal, signal } from '@angular/core';

const KEY_PREFIX = 'oh-sheet:';

export interface StoredIdsOptions {
  /** The key without its prefix, e.g. `pinned-rules`. */
  readonly storageKey: string;
  readonly isBrowser: boolean;
  /** Only until the browser tab is closed. */
  readonly forThisTab?: boolean;
}

export interface StoredIds {
  /** The saved ids, in order. `null` if nothing usable is saved, which is not the same as an empty list. */
  readonly ids: Signal<readonly string[] | null>;
  /**
   * Saves what `change` makes of the saved ids. It gets what another browser tab has saved in the meantime,
   * so that neither tab undoes the other's changes.
   */
  update(change: (ids: readonly string[] | null) => readonly string[]): void;
  /** Goes back to nothing saved. */
  clear(): void;
}

/**
 * A short list of ids kept on this device, such as pinned topics or the order of tabs.
 *
 * Every read and write is guarded: the server has no `localStorage`, a browser can refuse to write, and a
 * damaged value must not blank the page.
 */
export function createStoredIds({ storageKey, isBrowser, forThisTab = false }: StoredIdsOptions): StoredIds {
  const key = KEY_PREFIX + storageKey;
  const storage = () => (forThisTab ? sessionStorage : localStorage);

  function read(): string | null {
    if (!isBrowser) return null;
    try {
      return storage().getItem(key);
    } catch {
      return null;
    }
  }

  function write(value: string | null): void {
    if (!isBrowser) return;
    try {
      if (value === null) storage().removeItem(key);
      else storage().setItem(key, value);
    } catch {
      /* Storage is full or blocked. The list still works until the page is closed. */
    }
    lastSeen = read();
  }

  /** What is in the storage as far as this page knows. If it is something else, another tab wrote it. */
  let lastSeen = read();
  const ids = signal(parse(lastSeen));
  return {
    ids: ids.asReadonly(),
    update(change) {
      const saved = read();
      const next = change(saved === lastSeen ? ids() : parse(saved));
      ids.set(next);
      write(JSON.stringify(next));
    },
    clear() {
      ids.set(null);
      write(null);
    },
  };
}

function parse(saved: string | null): readonly string[] | null {
  try {
    const ids: unknown = JSON.parse(saved ?? 'null');
    return Array.isArray(ids) && ids.every(id => typeof id === 'string') ? ids : null;
  } catch {
    return null;
  }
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
