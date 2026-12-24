import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { CampaignLive } from '../../campaign-live.service';
import { PartySheets } from '../../party-sheets.service';
import { injectStaleText } from './stale-text';

describe('stale text', () => {
  /** The text for character 1 at 40 s. Its sheet failed at this time, or never loaded if null. */
  function textWhen({ connection = 'live', checked = 40_000, failed, isLoaded = true }: {
    connection?: 'live' | 'failing'; checked?: number; failed?: number | null; isLoaded?: boolean;
  }): string {
    const failedSince = new Map(failed === undefined ? [] : [[1, failed]]);
    const sheets = new Map(isLoaded ? [[1, {}]] : []);
    TestBed.resetTestingModule().configureTestingModule({
      providers: [
        { provide: PartySheets, useValue: { failedSince: () => failedSince, sheets: () => sheets } },
        { provide: CampaignLive, useValue: { connection: () => connection, lastChecked: () => checked } },
      ],
    });
    return TestBed.runInInjectionContext(() => injectStaleText())(1, 40_000);
  }

  it('is empty while the numbers are current', () => {
    expect(textWhen({})).toBe('');
  });

  it('gives the age of a sheet that could not be refreshed', () => {
    expect(textWhen({ failed: 10_000 })).toBe("Couldn't refresh, 30 s old");
  });

  it('counts from whichever was lost first, the sheet or the campaign', () => {
    expect(textWhen({ failed: 10_000, connection: 'failing', checked: 4_000 })).toBe("Couldn't refresh, 36 s old");
    expect(textWhen({ failed: 10_000, connection: 'failing', checked: 20_000 })).toBe("Couldn't refresh, 30 s old");
  });

  it('says that a loaded sheet is not updating while the campaign cannot be checked', () => {
    expect(textWhen({ connection: 'failing', checked: 25_000 })).toBe('Not updating, 15 s old');
  });

  it('gives no age for a sheet that never loaded', () => {
    expect(textWhen({ failed: null, isLoaded: false })).toBe('');
    expect(textWhen({ connection: 'failing', isLoaded: false })).toBe('');
  });
});
