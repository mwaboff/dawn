import { describe, expect, it } from 'vitest';

import { JournalAudience } from '../../../models/journal-api.model';
import { audienceOptions } from './audience-options';

const GM: JournalAudience = { kind: 'GM' };
const ALL: JournalAudience = { kind: 'ALL' };

describe('audienceOptions', () => {
  const labels = (...of: Parameters<typeof audienceOptions>) => audienceOptions(...of).map(({ label, isChosen }) => (isChosen ? `(${label})` : label));

  it('are the same whoever sees the thing', () => {
    expect(labels({ audience: GM, readers: GM, page: null, players: [] })).toEqual(['Everyone', '(GM only)']);
    expect(labels({ audience: ALL, readers: GM, page: { kind: 'PLACE', audience: GM }, players: [] })).toEqual(['Everyone', '(Like the page)', 'Always GM only']);
    expect(labels({ audience: GM, readers: GM, page: { kind: 'MAP', audience: ALL }, players: [] })).toEqual(['Everyone', 'Like the map', '(Always GM only)']);
  });

  it('choose nothing while that is not known', () => {
    expect(labels({ page: { kind: 'MAP', audience: ALL }, players: [] })).toEqual(['Everyone', 'Like the map', 'Always GM only']);
  });
});
