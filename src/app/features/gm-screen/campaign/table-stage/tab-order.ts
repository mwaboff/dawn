import { Signal, computed } from '@angular/core';

import { createStoredIds, mergeOrder } from '../../../../shared/utils/stored-ids';
import { StageTab, StageTabId } from './stage-tab.model';

/** A tab to move, and the tab it goes in front of. `before` is null for the end of the row. */
export interface TabMove {
  readonly id: StageTabId;
  readonly before: StageTabId | null;
}

export interface TabOrder {
  readonly tabs: Signal<readonly StageTab[]>;
  /** The GM's order differs from the first one. */
  readonly isChanged: Signal<boolean>;
  /** The tab to open the page on: the one used last, or the first in the GM's order. */
  opensOn(): StageTabId;
  use(id: StageTabId): void;
  move(move: TabMove): void;
  reset(): void;
}

export interface TabOrderOptions {
  /** The tabs in their first order. */
  readonly tabs: readonly StageTab[];
  /** Starts the storage keys. A layout with other tabs keeps its own under another name. */
  readonly name: string;
  readonly isBrowser: boolean;
}

/** What is saved may be from before the journal took the place of the notes. */
function currentIds(saved: readonly string[] | null): readonly string[] {
  return (saved ?? []).map(id => (id === 'notes' ? 'journal' : id));
}

/** The order the GM has put the tabs in, and the tab they used last. Both are kept on this device. */
export function createTabOrder({ tabs, name, isBrowser }: TabOrderOptions): TabOrder {
  const order = createStoredIds({ storageKey: `${name}-order`, isBrowser });
  const lastUsed = createStoredIds({ storageKey: `${name}-last`, isBrowser });
  const inOrder = computed(() => mergeOrder(tabs, currentIds(order.ids())));

  return {
    tabs: inOrder,
    isChanged: computed(() => inOrder().some((tab, index) => tab !== tabs[index])),
    opensOn: () => (tabs.find(tab => tab.id === currentIds(lastUsed.ids())[0]) ?? inOrder()[0]).id,
    use: id => lastUsed.update(() => [id]),
    // Moves the one tab in what is saved now, which another browser tab may have changed.
    move({ id, before }) {
      order.update(saved => {
        const others = mergeOrder(tabs, currentIds(saved)).map(tab => tab.id).filter(other => other !== id);
        const at = before ? others.indexOf(before) : others.length;
        return [...others.slice(0, at), id, ...others.slice(at)];
      });
    },
    reset: () => order.clear(),
  };
}
