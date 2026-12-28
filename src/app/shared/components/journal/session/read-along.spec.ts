import { Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalLine, JournalTypedLine } from '../../../models/journal-api.model';
import { lineBeingWritten, readAlong } from './read-along';

const line = (id: string, text: string, live = false): JournalLine => ({ id, text, live, at: '', forYou: false });

describe('The line being written', () => {
  const typed = signal<JournalTypedLine | null>(null);
  let shown: Signal<JournalTypedLine | null>;
  const says = (text: string, live = true) => {
    typed.set({ pageId: 's6', lineId: 'b', text, live });
    TestBed.tick();
    return shown()?.text;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    typed.set(null);
    shown = TestBed.runInInjectionContext(() => lineBeingWritten(typed));
  });

  afterEach(() => vi.useRealTimers());

  it('is there from the first letter to the end', () => {
    expect(shown()).toBeNull();
    expect(says('Some')).toBe('Some');
    expect(says('Something climbs')).toBe('Something climbs');
    expect(says('Something climbs', false)).toBeUndefined();
  });

  it('is gone at once when something else changes, as nobody knows whether it still counts', () => {
    says('Some');
    typed.set(null);

    expect(shown()).toBeNull();
  });

  it('is gone after half a minute without a letter, which begins again with each', () => {
    says('Some');
    vi.advanceTimersByTime(29_000);
    says('Something');
    vi.advanceTimersByTime(29_000);
    expect(shown()?.text).toBe('Something');

    vi.advanceTimersByTime(1_000);
    expect(shown()).toBeNull();
    expect(says('Something climbs')).toBe('Something climbs');
  });
});

describe('Reading along', () => {
  const loaded = signal<readonly JournalLine[]>([]);
  const typed = signal<JournalTypedLine | null>(null);
  let shown: Signal<readonly JournalLine[]>;
  const says = (text: string, live = true) => {
    typed.set({ pageId: 's6', lineId: 'b', text, live });
    return seen();
  };
  const seen = () => {
    TestBed.tick();
    return shown().map(({ text, live }) => (live ? `${text}|` : text));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    loaded.set([line('a', 'Four notes')]);
    typed.set(null);
    shown = TestBed.runInInjectionContext(() => readAlong(loaded, typed));
  });

  afterEach(() => vi.useRealTimers());

  it('shows a new line with its first letters, before it is loaded', () => {
    expect(says('Some')).toEqual(['Four notes', 'Some|']);
    expect(says('Something climbs')).toEqual(['Four notes', 'Something climbs|']);
  });

  it('goes by what was typed after the lines were loaded', () => {
    loaded.set([line('a', 'Four notes'), line('b', 'So', true)]);
    expect(says('Something')).toEqual(['Four notes', 'Something|']);
  });

  it('keeps the last text until the lines are here after another change, and then goes by them', () => {
    says('Something climbs');
    typed.set(null);
    expect(seen()).toEqual(['Four notes', 'Something climbs|']);

    loaded.set([line('a', 'Four notes'), line('b', 'Something climbs the pier')]);
    expect(seen()).toEqual(['Four notes', 'Something climbs the pier']);
  });

  it('shows a line that was hidden no more, whatever was typed into it', () => {
    says('The traitor');
    typed.set(null);
    loaded.set([line('a', 'Four notes')]);
    expect(seen()).toEqual(['Four notes']);
  });

  it('does not bring a line back that is not among the lines loaded later', () => {
    says('The traitor');
    loaded.set([line('a', 'Four notes')]);
    expect(seen()).toEqual(['Four notes']);
  });

  it('is not live any more after half a minute without a letter, and is again with the next', () => {
    says('Something');
    vi.advanceTimersByTime(30_000);
    expect(seen()).toEqual(['Four notes', 'Something']);

    expect(says('Something climbs')).toEqual(['Four notes', 'Something climbs|']);
  });

  it('leaves out a line that has ended without a text', () => {
    says('So');
    expect(says('', true)).toEqual(['Four notes', '|']);
    expect(says('', false)).toEqual(['Four notes']);
  });
});
