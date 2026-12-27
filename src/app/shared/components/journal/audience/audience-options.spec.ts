import { describe, expect, it } from 'vitest';

import { JournalAudience } from '../../../models/journal-api.model';
import { audienceOptions } from './audience-options';

const GM: JournalAudience = { kind: 'GM' };
const ALL: JournalAudience = { kind: 'ALL' };

describe('audienceOptions', () => {
  const labels = (of: Omit<Parameters<typeof audienceOptions>[0], 'hasLikePage'>, hasLikePage = true) =>
    audienceOptions({ ...of, hasLikePage }).map(({ label, isChosen }) => (isChosen ? `(${label})` : label));

  it('are the same whoever sees the thing', () => {
    expect(labels({ audience: GM, readers: GM, page: null, players: [] })).toEqual(['Everyone', '(GM only)']);
    expect(labels({ audience: ALL, readers: GM, page: { kind: 'PLACE', audience: GM }, players: [] })).toEqual(['Everyone', '(Like the page)', 'Always GM only']);
    expect(labels({ audience: GM, readers: GM, page: { kind: 'MAP', audience: GM }, players: [] })).toEqual(['Everyone', 'Like the map', '(Always GM only)']);
  });

  it('leave out a page that everyone has', () => {
    const page = { kind: 'MAP', audience: ALL } as const;
    expect(labels({ audience: ALL, readers: ALL, page, players: [] }, false)).toEqual(['(Everyone)', 'GM only']);
    expect(labels({ audience: GM, readers: GM, page, players: [] }, false)).toEqual(['Everyone', '(GM only)']);
  });

  it('are never like the page for a line, which its page follows', () => {
    expect(labels({ audience: ALL, readers: ALL, page: { kind: 'SESSION', audience: GM }, isLine: true, players: [] })).toEqual(['(Everyone)', 'GM only']);
  });

  it('tick only one, also when everyone has got the page since', () => {
    expect(labels({ audience: ALL, readers: ALL, page: { kind: 'MAP', audience: ALL }, players: [] })).toEqual(['Everyone', '(Like the map)', 'Always GM only']);
  });

  it('choose nothing while that is not known', () => {
    expect(labels({ page: { kind: 'MAP', audience: ALL }, players: [] })).toEqual(['Everyone', 'Like the map', 'Always GM only']);
  });
});
