import { inject } from '@angular/core';

import { CampaignLive } from '../../campaign-live.service';
import { shortTime } from '../../data-age';
import { PartySheets } from '../../party-sheets.service';

/**
 * Why a character's numbers may be old, and how old they are. Empty while they are current, or while
 * there are none. Call where `inject` works.
 */
export function injectStaleText(): (characterId: number, now: number) => string {
  const sheets = inject(PartySheets);
  const live = inject(CampaignLive);

  return (characterId, now) => {
    const failedSince = sheets.failedSince().get(characterId);
    if (failedSince === null) return '';
    const isLive = live.connection() === 'live';
    if (failedSince === undefined) {
      return isLive || !sheets.sheets().has(characterId) ? '' : `Not updating, ${shortTime(now - live.lastChecked())} old`;
    }
    const since = isLive ? failedSince : Math.min(failedSince, live.lastChecked());
    return `Couldn't refresh, ${shortTime(now - since)} old`;
  };
}
