import { describe, expect, it } from 'vitest';

import { gmJournalPage } from '../../../testing/journal-samples';
import { PageForm, PartForm, afterSaving, asNewPage, contentsOf, formOf, hasContentsOf, isSameForm, mergeInto, newForm } from './page-form';

const part = (id: string, text: string, more: Partial<PartForm> = {}): PartForm => ({ key: id, id, heading: '', text, ...more });
const written = (key: string, text: string, more: Partial<PartForm> = {}): PartForm => ({ key, heading: '', text, ...more });
const form = (parts: PartForm[], more: Partial<PageForm> = {}): PageForm => ({ kind: 'PERSON', title: 'Silas', summary: '', parts, ...more });
const texts = (of: PageForm) => of.parts.map(({ text }) => text);
const HIDDEN = { kind: 'GM' };

describe('page form', () => {
  it('sends all of a page back as it came', () => {
    const page = gmJournalPage('s5', {
      kind: 'SESSION', title: 'The flood', summary: 'Wet', session: { number: 5, date: '2026-12-13', running: false },
      parts: [{ id: 'x1', heading: 'Before', text: 'Dry', audience: { kind: 'SOME', userIds: [7] } }],
    });

    expect(contentsOf(formOf(page))).toEqual({
      kind: 'SESSION', title: 'The flood', summary: 'Wet', pictureId: null, sheetId: null, session: { number: 5, date: '2026-12-13' },
      parts: [{ id: 'x1', heading: 'Before', text: 'Dry' }],
    });
  });

  it('keeps the sheet of a person and of a character', () => {
    expect(formOf(gmJournalPage('a', { npc: { sheetId: 44, name: 'Silas' } })).sheetId).toBe(44);
    expect(formOf(gmJournalPage('b', { kind: 'CHARACTER', character: { sheetId: 12, name: 'Bo', level: 1 } })).sheetId).toBe(12);
  });

  it('gives a page without parts an empty one to write in, which is no change', () => {
    const page = gmJournalPage('empty', { parts: [] });

    expect(formOf(page).parts).toHaveLength(1);
    expect(contentsOf(formOf(page)).parts).toEqual([]);
    expect(isSameForm(formOf(page), formOf(page))).toBe(true);
  });

  it('leaves out empty and deleted parts', () => {
    const sent = contentsOf(form([part('x1', 'One'), written('n1', '  '), part('x2', 'Two', { isDeleted: true })]));

    expect(sent.parts.map(({ id }) => id)).toEqual(['x1']);
  });

  it('knows a page by its texts, whatever its ids', () => {
    const page = gmJournalPage('a', { title: 'Silas', parts: [{ id: 'x1', heading: 'A debt', text: 'Owes', audience: { kind: 'ALL' } }] });

    expect(hasContentsOf(form([written('n1', 'Owes', { heading: 'A debt ' })]), page)).toBe(true);
    expect(hasContentsOf(form([written('n1', 'Owes\u000b\r\n', { heading: 'A debt' })]), page)).toBe(true);
    expect(hasContentsOf(form([written('n1', 'Pays', { heading: 'A debt' })]), page)).toBe(false);
  });

  it('hides what comes back from a deleted page', () => {
    const [old, fresh] = asNewPage(form([part('x1', 'One'), written('n1', 'Two')])).parts;

    expect(old).toEqual({ key: 'x1', heading: '', text: 'One', audience: HIDDEN });
    expect(fresh.audience).toBeUndefined();
  });

  describe('after saving', () => {
    const sent = form([part('x1', 'One'), written('n1', 'Two', { audience: { kind: 'GM' } })]);
    const saved = gmJournalPage('silas', {
      parts: [{ id: 'x1', text: 'One', audience: { kind: 'ALL' } }, { id: 'x2', text: 'Two', audience: { kind: 'GM' } }],
    });

    it('gives new parts their ids, and forgets a choice that the server has now', () => {
      expect(afterSaving(sent, sent, saved).parts[1]).toEqual({ key: 'n1', id: 'x2', heading: '', text: 'Two', audience: undefined });
    });

    it('sends another choice that was made while the save was on its way', () => {
      const audiencesNow = (was: PartForm['audience'], is: PartForm['audience']) => {
        const [before, now] = [was, is].map(audience => form([written('n1', 'One', { audience })]));
        const page = gmJournalPage('silas', { parts: [{ id: 'x1', text: 'One', audience: was ?? { kind: 'ALL' } }] });
        return contentsOf(afterSaving(now, before, page)).parts[0].audience;
      };
      expect(audiencesNow({ kind: 'GM' }, { kind: 'ALL' })).toEqual({ kind: 'ALL' });
      expect(audiencesNow({ kind: 'ALL' }, { kind: 'GM' })).toEqual({ kind: 'GM' });
      expect(audiencesNow({ kind: 'SOME', userIds: [7, 8] }, { kind: 'SOME', userIds: [8, 7] })).toBeUndefined();
      expect(audiencesNow(undefined, { kind: 'GM' })).toEqual({ kind: 'GM' });
      expect(audiencesNow(undefined, undefined)).toBeUndefined();
    });

    it('keeps what was typed since', () => {
      const now = form([sent.parts[0], { ...sent.parts[1], text: 'Two and more' }, written('n2', 'Three')]);

      expect(texts(afterSaving(now, sent, saved))).toEqual(['One', 'Two and more', 'Three']);
    });

    it('hides a part that was deleted by the save and is wanted back', () => {
      const deleting = form([part('x1', 'One'), part('x9', 'Secret', { isDeleted: true })]);
      const now = form([part('x1', 'One'), part('x9', 'Secret')]);

      expect(afterSaving(now, deleting, saved).parts[1]).toEqual({ key: 'x9', heading: '', text: 'Secret', audience: HIDDEN });
    });
  });

  describe('merged into a version from somewhere else', () => {
    const start = form([part('x1', 'One'), part('x2', 'Two')], { summary: 'Runs the inn' });

    it('has the changes of both', () => {
      const mine = form([part('x1', 'One, mine'), part('x2', 'Two')], { summary: 'Runs the inn' });
      const theirs = form([part('x1', 'One'), part('x2', 'Two, theirs'), part('x3', 'Three, theirs')], { title: 'Old Silas', summary: 'Runs the inn' });

      const merged = mergeInto(theirs, start, mine);
      expect(texts(merged)).toEqual(['One, mine', 'Two, theirs', 'Three, theirs']);
      expect(merged.title).toBe('Old Silas');
    });

    it('has the GM\'s own where both changed the same', () => {
      const mine = form([part('x1', 'Mine'), part('x2', 'Two')], { summary: 'Mine' });
      const theirs = form([part('x1', 'Theirs'), part('x2', 'Two')], { summary: 'Theirs' });

      expect(texts(mergeInto(theirs, start, mine))[0]).toBe('Mine');
      expect(mergeInto(theirs, start, mine).summary).toBe('Mine');
    });

    it('brings a part back hidden that is gone there', () => {
      const mine = form([part('x1', 'One, mine'), part('x2', 'Two')]);

      expect(mergeInto(form([part('x2', 'Two')]), start, mine).parts[0]).toEqual({ key: 'x1', heading: '', text: 'One, mine', audience: HIDDEN });
    });

    it('does not double a part that an unanswered save has brought there', () => {
      const mine = form([...start.parts, written('n1', 'New')]);
      const theirs = form([...start.parts, part('x3', 'New'), part('x4', 'Theirs')]);

      expect(mergeInto(theirs, start, mine).parts.map(({ id }) => id)).toEqual(['x1', 'x2', 'x3', 'x4']);
    });
  });

  it('starts a new page with one empty part', () => {
    expect(contentsOf(newForm('PLACE'))).toMatchObject({ kind: 'PLACE', title: '', parts: [] });
  });

  it('sends a sheet only with a page that can have one', () => {
    expect(contentsOf(form([], { sheetId: 44 })).sheetId).toBe(44);
    expect(contentsOf(form([], { sheetId: 44, kind: 'PLACE' })).sheetId).toBeNull();
  });

  describe('with a part cut from another one', () => {
    const cut = written('n1', 'Cut', { likePart: 'x1' });

    it('is a part like any other after saving', () => {
      const saved = gmJournalPage('silas', { parts: [{ id: 'x5', text: 'Cut', audience: { kind: 'ALL' } }] });

      expect(afterSaving(form([cut]), form([cut]), saved).parts[0]).toMatchObject({ id: 'x5', likePart: undefined });
    });

    it('is hidden once nobody can say who saw that one', () => {
      const without = gmJournalPage('silas', { parts: [] });

      expect(afterSaving(form([cut]), form([]), without).parts[0].audience).toEqual(HIDDEN);
      expect(mergeInto(form([]), form([part('x1', 'One')]), form([cut])).parts[0].audience).toEqual(HIDDEN);
      expect(asNewPage(form([cut])).parts[0]).toEqual({ key: 'n1', heading: '', text: 'Cut', audience: HIDDEN });
    });
  });
});
