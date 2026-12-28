import { describe, expect, it } from 'vitest';

import { ALL, GM } from '../../../testing/journal-samples';
import { audienceOptions } from './audience-options';

describe('audienceOptions', () => {
  const labels = (of: Omit<Parameters<typeof audienceOptions>[0], 'hasSamePage'>, hasSamePage = true) =>
    audienceOptions({ ...of, hasSamePage }).map(({ label, isChosen }) => (isChosen ? `(${label})` : label));

  it('are the same whoever sees the thing', () => {
    expect(labels({ audience: GM, readers: GM, page: null, players: [] })).toEqual(['Everyone', '(GM only)']);
    expect(labels({ audience: ALL, readers: GM, page: { kind: 'PLACE', audience: GM }, players: [] })).toEqual(['Everyone', '(Same as the page)', 'Always GM only']);
    expect(labels({ audience: GM, readers: GM, page: { kind: 'MAP', audience: GM }, players: [] })).toEqual(['Everyone', 'Same as the map', '(Always GM only)']);
  });

  it('leave out a page that everyone has', () => {
    const page = { kind: 'MAP', audience: ALL } as const;
    expect(labels({ audience: ALL, readers: ALL, page, players: [] }, false)).toEqual(['(Everyone)', 'GM only']);
    expect(labels({ audience: GM, readers: GM, page, players: [] }, false)).toEqual(['Everyone', '(GM only)']);
  });

  it('say of a hidden page how long the thing stays hidden', () => {
    const [, same] = audienceOptions({ audience: ALL, readers: GM, page: { kind: 'PLACE', audience: GM }, players: [], hasSamePage: true });
    expect(same.note).toBe('GM only until you share it');
  });

  it('are never the same as the page for a line, which its page follows', () => {
    expect(labels({ audience: ALL, readers: ALL, page: { kind: 'SESSION', audience: GM }, isLine: true, players: [] })).toEqual(['(Everyone)', 'GM only']);
  });

  it('tick only one, also when everyone has got the page since', () => {
    expect(labels({ audience: ALL, readers: ALL, page: { kind: 'MAP', audience: ALL }, players: [] })).toEqual(['Everyone', '(Same as the map)', 'Always GM only']);
  });

  it('choose nothing while that is not known', () => {
    expect(labels({ page: { kind: 'MAP', audience: ALL }, players: [] })).toEqual(['Everyone', 'Same as the map', 'Always GM only']);
  });
});
