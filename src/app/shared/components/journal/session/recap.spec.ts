import { describe, expect, it } from 'vitest';

import { GmJournalIndex, GmJournalLine, GmJournalPage, JournalAudience } from '../../../models/journal-api.model';
import { gmJournalPage } from '../../../testing/journal-samples';
import { recapForm, withNewLines } from './recap';

const line = (id: string, text: string, kind: 'GM' | 'ALL' = 'ALL'): GmJournalLine => ({ id, text, audience: { kind }, at: '', step: 0 });
const bridge = { id: 'bridge', kind: 'MAP' as const, title: 'The Toll [Bridge]' };
const silas = { id: 'silas', kind: 'PERSON' as const, title: 'Silas' };

function session(overrides: Partial<GmJournalPage> = {}): GmJournalPage {
  return gmJournalPage('s6', {
    kind: 'SESSION', title: 'Session 6', session: { number: 6, running: true }, audience: { kind: 'ALL' }, parts: [],
    lines: [line('a', 'Four notes, very low.'), line('b', 'Silas lies.', 'GM'), line('c', 'The bridge is gone.')], ...overrides,
  });
}

function index(audiences: Record<string, JournalAudience['kind']>): GmJournalIndex {
  return {
    campaignName: '', revision: '', isEnded: false, characters: [], npcs: [], players: [], nextSessionNumber: 7,
    pages: [bridge, silas].map(page => ({ ...page, audience: { kind: audiences[page.id] ?? 'GM' } as JournalAudience })),
  };
}

describe('A recap to begin from', () => {
  it('has the lines that everyone has, and is for the GM only', () => {
    const { parts } = recapForm(session(), index({}));
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ text: 'Four notes, very low.\n\nThe bridge is gone.', audience: { kind: 'GM' } });
  });

  it('links what was on the table, as far as everyone still has it', () => {
    const { parts } = recapForm(session({ shown: [bridge, silas] }), index({ bridge: 'ALL' }));
    expect(parts[0].text).toContain('You saw [The Toll \\[Bridge\\]](page:bridge).');
    expect(parts[0].text).not.toContain('Silas');
  });

  it('has none of the lines if the page was hidden from everyone', () => {
    expect(recapForm(session({ audience: { kind: 'GM' } }), index({})).parts[0].text).toBe('');
  });

  it('leaves a recap alone that is there already', () => {
    const page = session({ parts: [{ id: 'p', text: 'Mine', audience: { kind: 'ALL' } }] });
    const form = recapForm(page, index({}));
    expect(form.parts.map(({ text }) => text)).toEqual(['Mine']);
    expect(withNewLines(form, page, index({}))).toBe(form);
  });

  it('adds only what is new to one that was begun earlier', () => {
    const begun = recapForm(session(), index({}));
    const changed = { ...begun, parts: begun.parts.map(part => ({ ...part, text: 'Bells rang.' })) };
    const page = session({ lines: [...session().lines, line('d', 'Nib is missing.')] });

    const now = withNewLines(changed, page, index({}));
    expect(now.parts[0].text).toBe('Bells rang.\n\nNib is missing.');
    expect(withNewLines(now, page, index({}))).toBe(now);
  });
});
