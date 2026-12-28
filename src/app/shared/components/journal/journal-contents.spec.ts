import { describe, expect, it } from 'vitest';

import { journalEntry, journalIndex } from '../../testing/journal-samples';
import { describeCharacter, describeSession, entriesOf, headingOfNew, sectionById } from './journal-contents';

describe('entriesOf', () => {
  it('holds the pages of one kind, in the order of the server', () => {
    const index = journalIndex([journalEntry('b'), journalEntry('x', { kind: 'PLACE' }), journalEntry('a')]);

    expect(entriesOf(index, sectionById('people')).map(({ page }) => page?.id)).toEqual(['b', 'a']);
  });

  it('leaves out the running session', () => {
    const session = (id: string, running: boolean) => journalEntry(id, { kind: 'SESSION', session: { number: 1, running } });

    const entries = entriesOf(journalIndex([session('s2', true), session('s1', false)]), sectionById('sessions'));

    expect(entries.map(({ page }) => page?.id)).toEqual(['s1']);
  });

  it('has every character, with or without a page, and the pages of those who left', () => {
    const maren = { sheetId: 1, name: 'Maren', level: 3, className: 'Ranger' };
    const tobb = { sheetId: 2, name: 'Tobb', level: 2, pageId: 'tobb' };
    const index = journalIndex(
      [journalEntry('tobb', { kind: 'CHARACTER', summary: 'Never late' }), journalEntry('gone', { kind: 'CHARACTER', title: 'Old Finn' })],
      { characters: [maren, tobb] },
    );

    const entries = entriesOf(index, sectionById('characters'));

    expect(entries.map(({ title, line, page }) => [title, line, page?.id])).toEqual([
      ['Maren', 'Ranger, level 3', undefined],
      ['Tobb', 'Never late', 'tobb'],
      ['Old Finn', undefined, 'gone'],
    ]);
  });
});

describe('headingOfNew', () => {
  it('says what is being begun, as far as there is a word for it', () => {
    expect((['PERSON', 'FRAME', 'OTHER', 'CHARACTER'] as const).map(headingOfNew)).toEqual(['New person', 'New campaign frame', 'New page', 'New page']);
  });
});

describe('the line about a character or session', () => {
  it('names what is known of a character', () => {
    const maren = { sheetId: 1, name: 'Maren', level: 3 };

    expect(describeCharacter({ ...maren, ancestry: 'Elf', className: 'Ranger', community: 'Wildborne' })).toBe('Elf Ranger, Wildborne, level 3');
    expect(describeCharacter(maren)).toBe('Level 3');
  });

  it('does not repeat the title of a session', () => {
    const session = { number: 5, date: '2026-12-01', running: false };

    expect(describeSession('The flood', session)).toBe('Session 5, December 1');
    expect(describeSession('Session 5', session)).toBe('December 1');
    expect(describeSession('Session 5', { number: 5, running: false })).toBe('');
  });
});
