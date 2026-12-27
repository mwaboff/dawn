import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { JournalDraft, JournalDrafts } from './journal-drafts.service';
import { newForm } from './page-editor/page-form';

const draft = (title: string, pageId: string | null = null): JournalDraft => {
  const start = newForm('PERSON');
  return { pageId, version: 1, readers: 'GM', start, form: { ...start, title }, unanswered: null };
};

describe('JournalDrafts', () => {
  const user = signal<{ id: number } | null>({ id: 3 });
  let drafts: JournalDrafts;
  const titles = (campaignId = 7) => drafts.of(campaignId).map(({ form }) => form.title);
  const asksBeforeClosing = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

  beforeEach(() => {
    localStorage.clear();
    user.set({ id: 3 });
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { user } }] });
    drafts = TestBed.inject(JournalDrafts);
  });

  afterEach(() => vi.restoreAllMocks());

  it('keeps drafts for the next visit, until they are removed', () => {
    const key = drafts.newKey(7);
    expect(drafts.write(key, draft('Silas'))).toBe(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { user } }] });
    drafts = TestBed.inject(JournalDrafts);
    expect(titles()).toEqual(['Silas']);

    drafts.remove(key);
    expect(titles()).toEqual([]);
  });

  it('shows them to nobody else and in no other campaign', () => {
    drafts.write(drafts.newKey(7), draft('Silas'));
    expect(titles(77)).toEqual([]);

    user.set({ id: 33 });
    expect(titles()).toEqual([]);
  });

  it.each(['{not json', 'null', '{"form":{}}', '{"form":{"title":"x","parts":[]}}'])('passes over what is damaged: %s', raw => {
    localStorage.setItem(drafts.newKey(7), raw);

    expect(titles()).toEqual([]);
  });

  it('keeps them in memory if the device refuses, and asks before the tab closes', () => {
    const refusing = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError');
    });
    const key = drafts.newKey(7);
    expect(drafts.write(key, draft('Silas'))).toBe(false);
    expect(titles()).toEqual(['Silas']);
    expect(drafts.unkeptTitles()).toEqual(['Silas']);
    expect(asksBeforeClosing()).toBe(true);

    refusing.mockRestore();
    drafts.write(key, draft('Silas'));
    expect(drafts.unkeptTitles()).toEqual([]);
    expect(asksBeforeClosing()).toBe(false);
  });

  it('keeps the draft of somebody unknown for as long as the app is open', () => {
    user.set(null);

    expect(drafts.write(drafts.newKey(7), draft('Silas'))).toBe(false);
    expect(titles()).toEqual(['Silas']);
    expect(localStorage).toHaveLength(0);
  });

  it('hears of what another tab has written', () => {
    const key = drafts.newKey(7);
    const count = computed(() => titles().length);
    expect(count()).toBe(0);
    localStorage.setItem(key, JSON.stringify(draft('Silas')));
    window.dispatchEvent(new StorageEvent('storage', { key }));

    expect(count()).toBe(1);
  });
});
