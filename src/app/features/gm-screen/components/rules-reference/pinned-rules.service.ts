import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject } from '@angular/core';

import { createStoredIds } from '../../../../shared/utils/stored-ids';
import { STATIC_GM_PANELS } from '../../content/panel-registry';
import { GmPanelDef } from '../../models/gm-panel.model';

/** What a GM looks up most. */
const DEFAULT_PINS: readonly string[] = ['traits', 'rests', 'conditions', 'difficulty'];

/** The order and the closed panels of the board that this page had before. */
const OLD_KEYS = ['gm-screen-order', 'gm-screen-collapsed', 'gm-screen-campaign-order', 'gm-screen-campaign-collapsed'];

/** The rules topics that the GM keeps at hand, on this device and in the order they were pinned. */
@Injectable({ providedIn: 'root' })
export class PinnedRules {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly stored = createStoredIds({ storageKey: 'pinned-rules', isBrowser: this.isBrowser });

  private readonly unfolded = createStoredIds({ storageKey: 'pinned-rules-unfolded', isBrowser: this.isBrowser, forThisTab: true });

  readonly topics = computed(() => pinnedBy(this.stored.ids()));
  /** The GM wants to see them also where they are folded away. */
  readonly isUnfolded = computed(() => this.unfolded.ids() !== null);

  constructor() {
    for (const storageKey of OLD_KEYS) createStoredIds({ storageKey, isBrowser: this.isBrowser }).clear();
  }

  isPinned(topic: GmPanelDef): boolean {
    return this.topics().includes(topic);
  }

  toggleFold(): void {
    if (this.isUnfolded()) this.unfolded.clear();
    else this.unfolded.update(() => []);
  }

  toggle(topic: GmPanelDef): void {
    // As the GM sees it here, whatever another browser tab has pinned.
    const isPinned = this.isPinned(topic);
    this.stored.update(saved => {
      const others = pinnedBy(saved).map(({ id }) => id).filter(id => id !== topic.id);
      return isPinned ? others : [...others, topic.id];
    });
  }
}

/** The defaults if nothing usable is saved. An empty list is: the GM removed all pins. */
function pinnedBy(saved: readonly string[] | null): readonly GmPanelDef[] {
  const pinned = topicsWith(saved ?? DEFAULT_PINS);
  return saved?.length && !pinned.length ? topicsWith(DEFAULT_PINS) : pinned;
}

function topicsWith(ids: readonly string[]): readonly GmPanelDef[] {
  return [...new Set(ids)].flatMap(id => STATIC_GM_PANELS.find(topic => topic.id === id) ?? []);
}
