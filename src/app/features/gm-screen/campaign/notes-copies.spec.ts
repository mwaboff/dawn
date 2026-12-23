import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotesCopies, NotesCopy, NotesMemory } from './notes-copies';

const copy = (text: string): NotesCopy => ({ text, version: 3, unanswered: null });

describe('NotesCopies', () => {
  let memory: NotesMemory;

  const open = (userId = 1, campaignId = 7) => new NotesCopies(userId, campaignId, memory);
  const fillDevice = () => vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });

  /** What is left after a reload: the device, and nothing the tab remembered. */
  function reload(): void {
    memory = new NotesMemory();
  }

  beforeEach(() => {
    reload();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('gives a copy to the next page of the same user and campaign', () => {
    open().write({ text: 'typed', version: 3, unanswered: 'sent' });

    expect(open().takeOver()).toEqual([{ text: 'typed', version: 3, unanswered: 'sent' }]);
  });

  it('gives nothing to another user or for another campaign', () => {
    open().write(copy('secret'));

    expect(open(2, 7).takeOver()).toEqual([]);
    expect(open(1, 77).takeOver()).toEqual([]);
  });

  it('keeps one copy for each open page', () => {
    open().write(copy('first tab'));
    open().write(copy('second tab'));

    expect(open().takeOver()).toHaveLength(2);
  });

  it('replaces the copies it took over with its own', () => {
    open().write(copy('old'));
    const copies = open();
    copies.takeOver();

    copies.write(copy('new'));

    expect(open().takeOver()).toEqual([copy('new')]);
  });

  it('leaves the copies it took over alone when its own cannot be written', () => {
    open().write(copy('old'));
    const copies = open();
    copies.takeOver();
    fillDevice();

    expect(copies.write(copy('new'))).toBe(false);
    reload();
    expect(open().takeOver()).toEqual([copy('old')]);
  });

  it('clears its own copy and the ones it took over', () => {
    open().write(copy('old'));
    const copies = open();
    copies.takeOver();

    copies.clear();

    expect(localStorage.length).toBe(0);
  });

  it('skips a copy it cannot read', () => {
    localStorage.setItem('gm-notes:1:7:0', 'not JSON');
    localStorage.setItem('gm-notes:1:7:1', '{"text":4}');

    expect(open().takeOver()).toEqual([]);
  });

  it('hands on a copy the device could not keep, until the tab is reloaded', () => {
    fillDevice();
    open().write(copy('typed'));
    expect(open().takeOver()).toEqual([copy('typed')]);

    reload();
    expect(open().takeOver()).toEqual([]);
  });

  it('hands on only the newest text while the device still has an older one', () => {
    open().write(copy('old'));
    fillDevice();
    const next = open();
    next.takeOver();
    next.write(copy('newer'));
    const last = open();

    expect(last.takeOver()).toEqual([copy('newer')]);
    last.clear();
    expect(localStorage.length).toBe(0);
  });

  it('knows when a page in this tab took over its copy', () => {
    const left = open();
    left.write(copy('typed'));
    expect(left.isTakenOver()).toBe(false);

    open().takeOver();
    expect(left.isTakenOver()).toBe(true);
  });

  it('knows when a page in another tab took over its copy', () => {
    const left = open();
    left.write(copy('typed'));
    localStorage.clear();

    expect(left.isTakenOver()).toBe(true);
  });

  it('was not taken over when it cleared its copy itself', () => {
    const left = open();
    left.write(copy('typed'));
    left.clear();

    expect(left.isTakenOver()).toBe(false);
  });

  it('remembers the newest notes saved in this tab, whatever order the answers arrive in', () => {
    open().rememberSaved({ text: 'second', version: 5 });
    open().rememberSaved({ text: 'first', version: 4 });

    expect(open().lastSaved).toEqual({ text: 'second', version: 5 });
    expect(open(2, 7).lastSaved).toBeUndefined();
  });
});
