import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GmJournalIndex } from '../../../../models/journal-api.model';
import { FakeJournalServer } from '../../../../testing/fake-journal-server';
import { gmJournalPage } from '../../../../testing/journal-samples';
import { PageForm, newForm } from '../page-form';
import { PageDetails } from './page-details';

describe('PageDetails', () => {
  let fixture: ComponentFixture<PageDetails>;
  const changed = vi.fn();
  const deleted = vi.fn();
  const host = () => fixture.nativeElement as HTMLElement;
  const labels = () => Array.from(host().querySelectorAll('label span')).map(element => element.textContent);
  const select = (label: string) => Array.from(host().querySelectorAll('label'))
    .find(element => element.textContent!.includes(label))!.querySelector('select')!;
  const deleteButton = () => Array.from(host().querySelectorAll('button')).find(element => element.textContent === 'Delete this page');

  async function render(form: Partial<PageForm>, pageId: string | null = null): Promise<void> {
    const server = new FakeJournalServer();
    server.npcs = [{ sheetId: 1, name: 'Silas' }, { sheetId: 2, name: 'Orrin' }];
    server.pages.set('silas', gmJournalPage('silas', { npc: { sheetId: 1, name: 'Silas' } }));
    let index!: GmJournalIndex;
    server.getGmIndex().subscribe(answer => (index = answer));
    fixture = TestBed.createComponent(PageDetails);
    fixture.componentRef.setInput('form', { ...newForm('PERSON'), ...form });
    fixture.componentRef.setInput('index', index);
    fixture.componentRef.setInput('pageId', pageId);
    fixture.componentInstance.changed.subscribe(changed);
    fixture.componentInstance.deleted.subscribe(deleted);
    await fixture.whenStable();
  }

  afterEach(() => vi.clearAllMocks());

  it('offers the NPCs that no other page has', async () => {
    await render({});
    expect(Array.from(select('NPC sheet').options).map(({ text }) => text)).toEqual(['None', 'Orrin']);

    await render({ sheetId: 1 }, 'silas');
    expect(select('NPC sheet').selectedOptions[0].text).toBe('Silas');
    select('NPC sheet').value = '';
    select('NPC sheet').dispatchEvent(new Event('change'));
    expect(changed).toHaveBeenLastCalledWith({ sheetId: undefined });
  });

  it('still shows a sheet that has left the campaign', async () => {
    await render({ sheetId: 9 });

    expect(select('NPC sheet').selectedOptions[0].text).toBe('Not in this campaign any more');
  });

  it('moves a page to another section, but not a session', async () => {
    await render({});
    select('Section').value = 'PLACE';
    select('Section').dispatchEvent(new Event('change'));
    expect(changed).toHaveBeenCalledWith({ kind: 'PLACE' });

    await render({ kind: 'SESSION' });
    expect(labels()).toEqual(['In one line']);
  });

  it('asks before it deletes a page', async () => {
    await render({}, 'silas');
    deleteButton()!.click();
    await fixture.whenStable();
    expect(deleted).not.toHaveBeenCalled();

    host().querySelector<HTMLElement>('.dialog-btn--confirm')!.click();
    expect(deleted).toHaveBeenCalledOnce();
  });

  it('deletes the page of a character too, but nothing that was never saved', async () => {
    await render({ kind: 'CHARACTER', sheetId: 5 }, 'tam');
    expect(deleteButton()).toBeDefined();

    await render({});
    expect(deleteButton()).toBeUndefined();
  });

  it('deletes nothing while a save is on its way', async () => {
    await render({}, 'silas');
    fixture.componentRef.setInput('isSaving', true);
    await fixture.whenStable();

    expect(deleteButton()).toHaveProperty('disabled', true);
  });
});
