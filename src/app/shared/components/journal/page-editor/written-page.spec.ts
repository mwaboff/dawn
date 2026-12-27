import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, Subject, tap, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { GmJournalPage, JournalAudience } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { FakeJournalServer } from '../../../testing/fake-journal-server';
import { gmJournalPage } from '../../../testing/journal-samples';
import { ANSWER_TIMEOUT_MS, SaveQueue } from '../../../utils/save-queue';
import { JournalDrafts } from '../journal-drafts.service';
import { newForm } from './page-form';
import { WritingTools, WrittenPage } from './written-page';

describe('WrittenPage', () => {
  let server: FakeJournalServer;
  let drafts: JournalDrafts;
  let tools: WritingTools;
  const onSaved = vi.fn<WritingTools['onSaved']>();
  const onOther = vi.fn<WritingTools['onOther']>();
  const onDeleted = vi.fn<WritingTools['onDeleted']>();
  /** What the signs in the editor go by. */
  let shown: GmJournalPage | null;

  const stored = (id = 'silas') => server.pages.get(id)!;
  const textsOf = (page: GmJournalPage) => page.parts.map(({ text }) => text);
  const kept = () => drafts.of(7);
  /** As the view does it after a save whose answer is missing or says that the readers have changed. */
  const look = () => (shown = stored() && gmJournalPage('silas', stored()));

  function edit(): WrittenPage {
    return WrittenPage.of(tools, look());
  }

  function type(page: WrittenPage, text: string): void {
    page.changePart(page.form().parts[0].key, { text });
  }

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    shown = null;
    server = new FakeJournalServer();
    server.pages.set('silas', gmJournalPage('silas', { title: 'Silas' }));
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { user: signal({ id: 3 }) } }] });
    drafts = TestBed.inject(JournalDrafts);
    tools = {
      campaignId: 7, journal: server as unknown as JournalService, drafts, saves: new SaveQueue(() => EMPTY),
      whileSharing: (_, save$) => save$.pipe(tap({ error: look })),
      shownPage: id => (shown?.id === id ? shown : null), onReadersChanged: look, onSaved, onOther, onDeleted,
    };
  });

  afterEach(() => vi.useRealTimers());

  it('is a draft from the first change until it is saved', () => {
    const page = edit();
    expect(kept()).toEqual([]);

    type(page, 'Changed');
    expect(kept()).toMatchObject([{ pageId: 'silas', form: { title: 'Silas' } }]);
    page.save();
    expect(textsOf(stored())).toEqual(['Changed']);
    expect(kept()).toEqual([]);
    expect(onSaved).toHaveBeenCalledWith(page, expect.objectContaining(stored()), expect.anything());
  });

  it('is no draft any more once a change is taken back', () => {
    const page = edit();
    type(page, 'Changed');
    type(page, 'Text of silas');

    expect(page.hasUnsaved()).toBe(false);
    expect(kept()).toEqual([]);
  });

  it('is not sent without a title', () => {
    const page = WrittenPage.ofNew(tools, newForm('PLACE'));
    page.save();

    expect(page.problem()).toEqual({ kind: 'noTitle' });
    expect(server.createPage).not.toHaveBeenCalled();
  });

  it('keeps the draft when the save fails, and goes on with it later', () => {
    const page = edit();
    type(page, 'Changed');
    server.next.push(503);
    page.save();
    expect(page.problem()).toEqual({ kind: 'failed', because: null });

    const [draft] = kept();
    const later = WrittenPage.from(tools, draft, draft.key);
    expect(kept()).toHaveLength(1);
    later.save();
    expect(textsOf(stored())).toEqual(['Changed']);
    expect(kept()).toEqual([]);
  });

  it('gives up on a silent server, and keeps the draft', () => {
    vi.useFakeTimers();
    const page = edit();
    type(page, 'Changed');
    server.next.push('silent');
    page.save();
    expect(page.isSaving()).toBe(true);

    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
    expect(page.isSaving()).toBe(false);
    expect(page.problem()?.kind).toBe('failed');
    expect(kept()).toHaveLength(1);
  });

  it.each<[number | HttpErrorResponse, string]>([
    [401, 'you are signed out'],
    [400, 'the campaign has ended'],
    [new HttpErrorResponse({ status: 400, error: { fieldErrors: { 'parts[0].text': 'Text must not exceed 50000 characters' } } }), 'Text must not exceed 50000 characters (part 1)'],
  ])('says why it was refused', (refusal, because) => {
    const page = edit();
    type(page, 'Changed');
    server.next.push(refusal);
    page.save();

    expect(page.problem()).toEqual({ kind: 'failed', because });
    expect(kept()).toHaveLength(1);
  });

  it('sends what was corrected after a refusal, not what was refused', () => {
    const page = edit();
    page.change({ title: 'Far too long' });
    server.next.push(400);
    page.save();
    page.change({ title: 'Short' });
    server.updatePage.mockClear();
    page.save();

    expect(server.updatePage.mock.calls.map(([, , { title }]) => title)).toEqual(['Short']);
    expect(page.problem()).toBeNull();
  });

  it('keeps what is typed while the save is on its way', () => {
    vi.useFakeTimers();
    const page = edit();
    type(page, 'First');
    server.next.push('slow');
    page.save();
    type(page, 'First, second');
    vi.advanceTimersByTime(1000);

    expect(textsOf(stored())).toEqual(['First']);
    expect(page.isChanged()).toBe(true);
    expect(kept()).toHaveLength(1);
    page.save();
    expect(textsOf(stored())).toEqual(['First, second']);
  });

  describe('when the answer was lost', () => {
    it('does not take its own save for somebody else\'s', () => {
      const page = edit();
      type(page, 'First');
      page.addPart({ kind: 'GM' });
      page.changePart(page.form().parts[1].key, { text: 'New' });
      server.next.push('lost');
      page.save();
      type(page, 'First, second');
      page.save();

      expect(page.problem()).toBeNull();
      expect(textsOf(stored())).toEqual(['First, second', 'New']);
    });

    it('makes a new page only once, also after the tab was closed', () => {
      const page = WrittenPage.ofNew(tools, { ...newForm('PLACE'), title: 'The mill' });
      type(page, 'It turns');
      server.next.push('lost');
      page.save();

      const [draft] = kept();
      const later = WrittenPage.from(tools, draft, draft.key);
      type(later, 'It turns again');
      later.save();
      const mills = [...server.pages.values()].filter(({ title }) => title === 'The mill');
      expect(mills.map(textsOf)).toEqual([['It turns again']]);
    });

    it('makes a new page if it did not arrive, whatever else has its title', () => {
      server.pages.set('other', gmJournalPage('other', { kind: 'PLACE', title: 'The mill' }));
      const page = WrittenPage.ofNew(tools, { ...newForm('PLACE'), title: 'The mill' });
      type(page, 'It turns');
      server.next.push(0);
      page.save();
      page.save();

      expect(server.pages.size).toBe(3);
      expect(textsOf(stored('other'))).toEqual(['Text of other']);
    });
  });

  describe('when the page was changed somewhere else', () => {
    function meetOther(): WrittenPage {
      const page = edit();
      type(page, 'Mine');
      server.changeElsewhere('silas', { summary: 'Theirs', parts: [...stored().parts, { id: 'x2', text: 'Theirs', audience: { kind: 'ALL' } }] });
      page.save();
      expect(page.problem()).toEqual({ kind: 'changed' });
      return page;
    }

    it('saves the GM\'s own over it, without dropping what is new there', () => {
      meetOther().keepMine();

      expect(textsOf(stored())).toEqual(['Mine', 'Theirs']);
      expect(stored().summary).toBe('Theirs');
      expect(kept()).toEqual([]);
    });

    it('hands over the other version, and gives up the GM\'s own', () => {
      const page = meetOther();
      page.loadOther();

      expect(onOther).toHaveBeenCalledWith(page, stored());
      expect(kept()).toEqual([]);
    });

    it('gives up nothing if the other version can\'t be loaded', () => {
      server.getGmPage.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      meetOther().loadOther();

      expect(onOther).not.toHaveBeenCalled();
      expect(kept()).toHaveLength(1);
    });

    it('still asks if the other version can\'t be loaded', () => {
      const page = meetOther();
      server.getGmPage.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      page.keepMine();

      expect(page.problem()).toEqual({ kind: 'changed' });
      expect(page.isSaving()).toBe(false);
    });
  });

  describe('a page with a picture', () => {
    const picture = { id: 'pic1', title: 'Silas', width: 300, height: 400 };
    const sentPictures = () => server.updatePage.mock.calls.map(([, , { pictureId }]) => pictureId);
    beforeEach(() => server.changeElsewhere('silas', { picture }));

    it('keeps it when a draft is saved, also if the answer was lost', () => {
      type(edit(), 'Changed');
      const [draft] = kept();
      const later = WrittenPage.from(tools, draft, draft.key);
      server.next.push('lost');
      later.save();
      type(later, 'Changed again');
      later.save();

      expect(sentPictures()).toEqual(['pic1', 'pic1']);
      expect(stored()).toMatchObject({ picture, parts: [{ text: 'Changed again' }] });
    });

    it('keeps the newer one with "Keep mine"', () => {
      const page = edit();
      type(page, 'Mine');
      server.changeElsewhere('silas', { picture: { ...picture, id: 'pic2' } });
      page.save();
      page.keepMine();

      expect(stored()).toMatchObject({ picture: { id: 'pic2' }, parts: [{ text: 'Mine' }] });
    });

    it('takes it along to a new page', () => {
      const page = edit();
      type(page, 'Mine');
      server.pages.clear();
      page.save();
      page.saveAsNew();

      expect(server.createPage.mock.lastCall![1].pictureId).toBe('pic1');
    });
  });

  it('can be saved as a new, hidden page when it was deleted somewhere else', () => {
    server.changeElsewhere('silas', { audience: { kind: 'ALL' } });
    const page = edit();
    type(page, 'Mine');
    server.pages.clear();
    page.save();
    expect(page.problem()).toEqual({ kind: 'deleted' });

    page.saveAsNew();
    expect([...server.pages.values()]).toMatchObject([{ title: 'Silas', audience: { kind: 'GM' }, parts: [{ text: 'Mine', audience: { kind: 'GM' } }] }]);
    expect(kept()).toEqual([]);
  });

  it('does not touch a draft that somebody went on with', () => {
    const page = edit();
    type(page, 'First');
    server.next.push('lost');
    page.save();
    const [draft] = kept();
    const later = WrittenPage.from(tools, draft, draft.key);
    type(later, 'Second');

    server.getGmPage.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    page.save();
    expect(page.problem()?.kind).toBe('failed');
    expect(kept()).toMatchObject([{ form: { parts: [{ text: 'Second' }] } }]);
  });

  describe('who sees a part, after a save without an answer', () => {
    const GM: JournalAudience = { kind: 'GM' };
    const ALL: JournalAudience = { kind: 'ALL' };
    const SAM: JournalAudience = { kind: 'SOME', userIds: [7] };
    /** Everything that was ever on the server for a part with this text or its beginning. */
    const sentFor = () => server.updatePage.mock.calls.map(([, , { parts }]) => parts.at(-1)!);

    it.each(['ALL', 'GM'] as const)('is what the GM chose last, on a page for %s, for new and old parts and whether it arrived or not', page => {
      for (const isNew of [true, false]) {
        for (const fate of ['lost', 0] as const) {
          for (const [first, then] of [[ALL, GM], [SAM, GM], [GM, ALL], [GM, SAM], [ALL, SAM], [SAM, ALL]]) {
            server.pages.set('silas', gmJournalPage('silas', { title: 'Silas', audience: { kind: page }, parts: [{ id: 'old', text: 'Old', audience: GM }] }));
            server.updatePage.mockClear();
            const written = edit();
            const key = isNew ? written.addPart({ kind: 'GM' }) : written.form().parts[0].key;
            written.changePart(key, { text: 'A visitor came.' });
            written.chooseReaders(key, first);
            server.next.push(fate);
            written.save();
            // A new part that is hidden changes nothing about what anybody sees.
            expect(written.isSharingOpen()).toBe(!isNew || first.kind !== 'GM');

            written.chooseReaders(key, then);
            written.changePart(key, { text: 'It was the duke.' });
            written.save();

            expect(stored().parts.at(-1)).toMatchObject({ text: 'It was the duke.', audience: then });
            expect(stored().parts).toHaveLength(isNew ? 2 : 1);
            expect(sentFor().map(({ text, audience }) => [text, audience])).toEqual([['A visitor came.', first], ['It was the duke.', then]]);
            expect(written.isSharingOpen()).toBe(false);
          }
        }
      }
    });

    it('does not send the old contents again, in which the GM has hidden something since', () => {
      server.changeElsewhere('silas', { audience: ALL });
      const page = edit();
      const key = page.addPart({ kind: 'GM' });
      page.changePart(key, { text: 'It was the duke.' });
      page.chooseReaders(key, ALL);
      server.next.push(0);
      page.save();
      page.chooseReaders(key, GM);
      page.save();

      expect(sentFor().map(({ audience }) => audience)).toEqual([ALL, GM]);
      expect(onSaved.mock.lastCall![2]).toMatchObject({ isRepeat: true, chosen: [{ audience: GM }] });
    });

    it('is not for a page that somebody was given meanwhile', () => {
      const page = edit();
      type(page, 'It was the duke.');
      server.changeElsewhere('silas', { audience: ALL, version: 0 });
      server.pages.set('silas', { ...stored(), version: 1 });
      page.save();
      expect(page.problem()).toEqual({ kind: 'readers' });
      expect(textsOf(stored())).toEqual(['Text of silas']);
      expect(kept()).toMatchObject([{ form: { parts: [{ text: 'It was the duke.' }] } }]);

      page.save();
      expect(textsOf(stored())).toEqual(['It was the duke.']);
      expect(kept()).toEqual([]);
    });

    it('is as it was with the tap, also if the save has to wait', () => {
      const page = edit();
      type(page, 'It was the duke.');
      const before = new Subject<void>();
      tools.saves.add(before).subscribe();
      page.save();
      server.pages.set('silas', { ...stored(), audience: ALL });
      look();
      before.complete();

      expect(server.updatePage.mock.lastCall![2].readers).toBe('GM');
      expect(page.problem()).toEqual({ kind: 'readers' });
      expect(textsOf(stored())).toEqual(['Text of silas']);
    });

    it('is as it was last seen while the page of a draft is not loaded', () => {
      type(edit(), 'It was the duke.');
      const [draft] = kept();
      shown = null;
      server.pages.set('silas', { ...stored(), audience: ALL });
      const later = WrittenPage.from(tools, draft, draft.key);
      later.save();

      expect(later.problem()).toEqual({ kind: 'readers' });
      expect(textsOf(stored())).toEqual(['Text of silas']);
    });

    it('is looked at again before "Keep mine" goes to others', () => {
      const page = edit();
      type(page, 'It was the duke.');
      server.changeElsewhere('silas', { title: 'Old Silas', audience: ALL });
      page.save();
      expect(page.problem()).toEqual({ kind: 'changed' });
      page.keepMine();

      expect(page.problem()).toEqual({ kind: 'readers' });
      expect(textsOf(stored())).toEqual(['Text of silas']);
    });

    it('is not for a new page that had arrived and was given to somebody since', () => {
      const page = WrittenPage.ofNew(tools, { ...newForm('PLACE'), title: 'The mill' });
      type(page, 'It is empty.');
      server.next.push('lost');
      page.save();
      const [, arrived] = [...server.pages.values()];
      server.pages.set(arrived.id, { ...arrived, audience: ALL });
      type(page, 'Silas did it.');
      page.save();

      expect(page.problem()).toEqual({ kind: 'readers' });
      expect(page.pageId()).toBe(arrived.id);
      expect(textsOf(stored(arrived.id))).toEqual(['It is empty.']);
      expect(kept()).toMatchObject([{ pageId: arrived.id, readers: 'GM', form: { parts: [{ text: 'Silas did it.' }] } }]);
    });

    it('asks when somebody else has changed the page meanwhile', () => {
      const page = edit();
      type(page, 'Mine');
      server.next.push(0);
      page.save();
      server.changeElsewhere('silas', { title: 'Old Silas' });
      page.save();

      expect(page.problem()).toEqual({ kind: 'changed' });
      expect(stored().title).toBe('Old Silas');
    });
  });

  describe('its parts', () => {
    let page: WrittenPage;
    const texts = () => page.form().parts.filter(part => !part.isDeleted).map(({ text }) => text);
    const keyOf = (text: string) => page.form().parts.find(part => part.text === text)!.key;

    beforeEach(() => {
      server.changeElsewhere('silas', { parts: ['a', 'b', 'c'].map(id => ({ id, text: id, audience: { kind: 'ALL' as const } })) });
      page = edit();
    });

    it('move past each other, and past what is deleted', () => {
      page.movePart(keyOf('c'), -1);
      expect(texts()).toEqual(['a', 'c', 'b']);

      page.deletePart(keyOf('c'));
      page.movePart(keyOf('b'), -1);
      expect(texts()).toEqual(['b', 'a']);
      page.movePart(keyOf('b'), -1);
      expect(texts()).toEqual(['b', 'a']);
    });

    it('come back where they were until the page is saved', () => {
      const b = keyOf('b');
      page.deletePart(b);
      expect(texts()).toEqual(['a', 'c']);
      page.restorePart(b);
      expect(page.isChanged()).toBe(false);

      page.deletePart(b);
      page.save();
      expect(textsOf(stored())).toEqual(['a', 'c']);
    });

    it('go at once if nothing is in them', () => {
      page.deletePart(page.addPart({ kind: 'GM' }));

      expect(page.form().parts).toHaveLength(3);
    });
  });

  describe('hiding lines', () => {
    it('cuts them out, for the same readers as before around them', () => {
      server.changeElsewhere('silas', { audience: { kind: 'ALL' }, parts: [{ id: 'x1', text: 'One\nTwo\nThree', audience: { kind: 'SOME', userIds: [7] } }] });
      const page = edit();
      page.hideLines('x1', { start: 4, end: 7 });
      expect(page.justHidden()).toBe(page.form().parts[1].key);
      page.save();

      expect(stored().parts.map(({ text, audience }) => [text, audience.kind])).toEqual([['One', 'SOME'], ['Two', 'GM'], ['Three', 'SOME']]);
    });

    it.each(['slow', 'lost'] as const)('can not be undone once a save was sent, whose answer is %s', fate => {
      vi.useFakeTimers();
      server.changeElsewhere('silas', { audience: { kind: 'ALL' } });
      const page = edit();
      page.hideLines(page.form().parts[0].key, { start: 0, end: 13 });
      expect(page.justHidden()).not.toBeNull();
      server.next.push(fate);
      page.save();
      expect(page.justHidden()).toBeNull();
      expect(page.undoHiding()).toBeNull();

      vi.advanceTimersByTime(1000);
      if (fate === 'lost') page.save();
      expect(stored().parts[0].audience).toEqual({ kind: 'GM' });
      expect(page.isChanged()).toBe(false);
    });

    it('can be undone until something else is changed', () => {
      server.changeElsewhere('silas', { parts: [{ id: 'x1', text: 'One\nTwo', audience: { kind: 'ALL' } }] });
      const page = edit();
      page.hideLines('x1', { start: 4, end: 7 });
      page.undoHiding();
      expect(page.isChanged()).toBe(false);

      page.hideLines('x1', { start: 4, end: 7 });
      page.change({ title: 'Old Silas' });
      expect(page.justHidden()).toBeNull();
      page.undoHiding();
      expect(page.form().title).toBe('Old Silas');
      expect(page.form().parts).toHaveLength(2);
    });
  });

  describe('with a sheet that can not be linked any more', () => {
    const refusal = new HttpErrorResponse({ status: 400, error: { fieldErrors: { sheetId: 'must be an NPC of this campaign' } } });

    it.each([['PERSON', 'PERSON'], ['CHARACTER', 'PERSON']] as const)('saves a new page without it: %s', (kind, savedAs) => {
      server.pages.clear();
      const page = WrittenPage.ofNew(tools, newForm(kind, { title: 'Bo', sheetId: 12 }));
      server.next.push(refusal);
      page.save();
      expect(page.problem()).toEqual({ kind: 'noSheet' });

      page.saveWithoutSheet();
      expect([...server.pages.values()]).toMatchObject([{ kind: savedAs, title: 'Bo' }]);
      expect(server.createPage.mock.lastCall![1].sheetId).toBeNull();
    });
  });

  describe('deleting the page', () => {
    it('takes its draft along', () => {
      const page = edit();
      type(page, 'Changed');
      page.deletePage();

      expect(server.pages.size).toBe(0);
      expect(kept()).toEqual([]);
      expect(onDeleted).toHaveBeenCalledWith(page);
    });

    it('is done if somebody else was quicker', () => {
      const page = edit();
      server.pages.clear();
      page.deletePage();

      expect(onDeleted).toHaveBeenCalledOnce();
    });

    it('keeps all if it fails', () => {
      const page = edit();
      type(page, 'Changed');
      server.next.push(0);
      page.deletePage();

      expect(page.problem()).toEqual({ kind: 'notDeleted', because: null });
      expect(kept()).toHaveLength(1);
      expect(onDeleted).not.toHaveBeenCalled();
    });
  });

  describe('a picture', () => {
    const picture = { id: 'p4', title: '', width: 4, height: 3 };

    it('is saved with the page, and stays with it', () => {
      server.pictures = [picture];
      const page = edit();
      page.change({ picture });
      page.save();
      expect(stored().picture).toEqual(picture);

      type(page, 'Changed');
      page.save();
      expect(stored().picture).toEqual(picture);
    });

    it('that has gone from the server costs no text', () => {
      const page = edit();
      type(page, 'Changed');
      page.change({ picture });
      page.save();
      expect(page.problem()).toEqual({ kind: 'noPicture' });
      expect(kept()).toHaveLength(1);

      page.saveWithoutPicture();
      expect(textsOf(stored())).toEqual(['Changed']);
      expect(stored().picture).toBeUndefined();
    });

    it('is no problem any more once another one is chosen', () => {
      const page = edit();
      page.change({ picture });
      page.save();
      page.change({ title: 'Other' });
      expect(page.problem()).toEqual({ kind: 'noPicture' });
      page.change({ picture: { ...picture, id: 'p5' } });

      expect(page.problem()).toBeNull();
    });

    it('tells two new pages of the same name apart after a lost answer', () => {
      server.pictures = [picture, { ...picture, id: 'p5' }];
      const add = (id: string) => {
        const page = WrittenPage.ofNew(tools, newForm('PICTURE'));
        page.change({ title: 'The harbor', picture: { ...picture, id } });
        page.save();
        return page;
      };
      add('p4');
      server.next.push(500);
      add('p5').save();

      expect([...server.pages.values()].filter(({ kind }) => kind === 'PICTURE').map(page => page.picture?.id)).toEqual(['p4', 'p5']);
    });
  });
});
