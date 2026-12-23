import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotesCopies, NotesCopy } from './notes-copies';

const copy = (text: string): NotesCopy => ({ text, version: 3, unanswered: null });

describe('NotesCopies', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('gives a copy to the next page of the same user and campaign', () => {
    new NotesCopies(1, 7).write({ text: 'typed', version: 3, unanswered: 'sent' });

    expect(new NotesCopies(1, 7).takeOver()).toEqual([{ text: 'typed', version: 3, unanswered: 'sent' }]);
  });

  it('gives nothing to another user or for another campaign', () => {
    new NotesCopies(1, 7).write(copy('secret'));

    expect(new NotesCopies(2, 7).takeOver()).toEqual([]);
    expect(new NotesCopies(1, 77).takeOver()).toEqual([]);
  });

  it('keeps one copy for each open page', () => {
    new NotesCopies(1, 7).write(copy('first tab'));
    new NotesCopies(1, 7).write(copy('second tab'));

    expect(new NotesCopies(1, 7).takeOver()).toHaveLength(2);
  });

  it('replaces the copies it took over with its own', () => {
    new NotesCopies(1, 7).write(copy('old'));
    const copies = new NotesCopies(1, 7);
    copies.takeOver();

    copies.write(copy('new'));

    expect(new NotesCopies(1, 7).takeOver()).toEqual([copy('new')]);
  });

  it('leaves the copies it took over alone when its own cannot be written', () => {
    new NotesCopies(1, 7).write(copy('old'));
    const copies = new NotesCopies(1, 7);
    copies.takeOver();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });

    expect(copies.write(copy('new'))).toBe(false);
    expect(new NotesCopies(1, 7).takeOver()).toEqual([copy('old')]);
  });

  it('clears its own copy and the ones it took over', () => {
    new NotesCopies(1, 7).write(copy('old'));
    const copies = new NotesCopies(1, 7);
    copies.takeOver();

    copies.clear();

    expect(localStorage.length).toBe(0);
  });

  it('skips a copy it cannot read', () => {
    localStorage.setItem('gm-notes:1:7:0', 'not JSON');
    localStorage.setItem('gm-notes:1:7:1', '{"text":4}');

    expect(new NotesCopies(1, 7).takeOver()).toEqual([]);
  });
});
