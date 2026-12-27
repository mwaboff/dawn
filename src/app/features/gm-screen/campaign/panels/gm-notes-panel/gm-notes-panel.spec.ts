import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { installResizeObserverStub } from '../../../../../shared/testing/resize-observer.stub';
import { GmNotes, NotesStatus } from '../../gm-notes.service';
import { GmNotesPanel } from './gm-notes-panel';

/** What the panel reads and calls. How notes are saved is in the spec of {@link GmNotes}. */
function notesStub() {
  return {
    text: signal('the door is a mimic'),
    status: signal<NotesStatus>('saved'),
    theirs: signal<{ text: string; version: number } | null>(null),
    refusedBecause: signal<string | null>(null),
    keptOnDevice: signal(true),
    tooLongBy: signal(0),
    newer: signal<{ text: string; version: number } | null>(null),
    cameFromElsewhere: signal(false),
    type: vi.fn(),
    save: vi.fn(),
    retry: vi.fn(),
    keepBoth: vi.fn(),
    useTheirs: vi.fn(),
    showNewer: vi.fn(),
    scrollTop: 0,
  };
}

describe('GmNotesPanel', () => {
  let fixture: ComponentFixture<GmNotesPanel>;
  let notes: ReturnType<typeof notesStub>;
  let element: HTMLElement;

  const input = () => element.querySelector<HTMLTextAreaElement>('.notes__input')!;
  const button = (text: string) =>
    Array.from(element.querySelectorAll('button')).find(({ textContent }) => textContent?.trim() === text);
  const alert = () => element.querySelector('[role="alert"]')?.textContent?.trim();
  const status = () => element.querySelector('[role="status"]')?.textContent?.trim();

  beforeEach(() => {
    notes = notesStub();
    TestBed.configureTestingModule({ imports: [GmNotesPanel], providers: [{ provide: GmNotes, useValue: notes }] });
    fixture = TestBed.createComponent(GmNotesPanel);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.detectChanges();
  });

  it('gives paper the whole text by itself, and none of what only acts', () => {
    notes.text.set('the door is a mimic\n'.repeat(200));
    fixture.detectChanges();

    expect(element.querySelector('.notes__paper')!.textContent).toBe(notes.text());
    expect(input().classList).toContain('no-print');
    expect(element.querySelector('.notes__head')!.classList).toContain('no-print');
  });

  it('is at the same place when the notes are opened again', async () => {
    input().scrollTop = 300;
    input().dispatchEvent(new Event('scroll'));
    fixture.destroy();
    const again = TestBed.createComponent(GmNotesPanel);
    document.body.append(again.nativeElement);
    await again.whenStable();

    expect(again.nativeElement.querySelector('.notes__input').scrollTop).toBe(300);
    again.nativeElement.remove();
  });

  it('keeps the place of the GM when the box changes its width', () => {
    const observers = installResizeObserverStub();
    let width = 800;
    vi.spyOn(HTMLTextAreaElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ width }) as DOMRect);
    // Twice as tall at half the width.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => 1000 * (++calls % 2 === 1 ? 1 : 2));
    let calls = 0;
    const panel = TestBed.createComponent(GmNotesPanel);
    panel.detectChanges();
    const box = panel.nativeElement.querySelector('.notes__input');
    box.scrollTop = 300;
    box.dispatchEvent(new Event('scroll'));
    width = 400;
    observers.triggerAll();

    expect(box.scrollTop).toBe(600);
    observers.restore();
    vi.restoreAllMocks();
  });

  it('shows the notes', () => {
    expect(input().value).toBe('the door is a mimic');
  });

  it.each([[44_999, undefined], [45_000, '45000 / 50000']])('with %i characters, the count is %s', (length, count) => {
    notes.text.set('x'.repeat(length));
    fixture.detectChanges();

    expect(element.querySelector('.notes__count')?.textContent).toBe(count);
  });

  it('passes on what is typed, and saves when the GM leaves the box', () => {
    input().value = 'typed';
    input().dispatchEvent(new Event('input'));
    input().dispatchEvent(new Event('blur'));

    expect(notes.type).toHaveBeenCalledWith('typed');
    expect(notes.save).toHaveBeenCalledOnce();
  });

  it('says whether the notes are saved', () => {
    expect(status()).toBe('Saved');
    notes.status.set('saving');
    fixture.detectChanges();

    expect(status()).toBe('Saving');
  });

  describe('after a failed save', () => {
    beforeEach(() => {
      notes.status.set('failed');
      fixture.detectChanges();
    });

    it('says where the text is', () => {
      expect(alert()).toBe('Not saved. Your text is kept on this device.');
      expect(status()).toBe('');
    });

    it('says why, if the server refused it, and warns when there is no copy', () => {
      notes.refusedBecause.set('you are signed out');
      notes.keptOnDevice.set(false);
      fixture.detectChanges();

      expect(alert()).toBe('Not saved, because you are signed out. Keep this page open, or your text is lost.');
    });

    it('tries again and returns to the text', async () => {
      button('Try again')?.click();
      await fixture.whenStable();

      expect(notes.retry).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(input());
    });
  });

  describe('when the notes were changed somewhere else', () => {
    beforeEach(() => {
      notes.status.set('changed');
      notes.theirs.set({ text: 'the door is a <door>', version: 5 });
      fixture.detectChanges();
    });

    it('says so and shows the other version as plain text', () => {
      expect(alert()).toBe('Not saved. Changed somewhere else, see below.');
      expect(element.querySelector('.notes__theirs')?.textContent).toBe('the door is a <door>');
    });

    it('asks to keep the page open when there is no copy on the device', () => {
      notes.keptOnDevice.set(false);
      fixture.detectChanges();

      expect(alert()).toContain('Keep this page open.');
    });

    it('offers both choices', () => {
      button('Keep both')?.click();
      button('Use theirs')?.click();

      expect(notes.keepBoth).toHaveBeenCalledOnce();
      expect(notes.useTheirs).toHaveBeenCalledOnce();
    });
  });

  describe('when newer notes arrive', () => {
    const arrive = () => {
      notes.newer.set({ text: 'the door is a door', version: 5 });
      fixture.detectChanges();
    };

    it('shows them when the cursor is somewhere else', () => {
      arrive();

      expect(notes.showNewer).toHaveBeenCalledOnce();
    });

    it('only says so while the cursor is in the box', () => {
      input().focus();
      arrive();

      expect(notes.showNewer).not.toHaveBeenCalled();
      expect(status()).toBe('Changed somewhere else');
    });

    it('shows them on request and returns to the text', async () => {
      input().focus();
      arrive();
      button('Show')?.click();
      await fixture.whenStable();

      expect(notes.showNewer).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(input());
    });

    it('shows them with the first check after the GM left the box', () => {
      input().focus();
      arrive();
      input().blur();
      expect(notes.showNewer).not.toHaveBeenCalled();
      arrive();

      expect(notes.showNewer).toHaveBeenCalledOnce();
    });

    it('says where the text came from', () => {
      notes.cameFromElsewhere.set(true);
      fixture.detectChanges();

      expect(status()).toBe('Updated');
    });
  });

  it('says how much to take out of notes that are too long', () => {
    notes.status.set('saving');
    notes.tooLongBy.set(20);
    fixture.detectChanges();

    expect(alert()).toBe('Too long to save. Take out at least 20 characters.');
    expect(status()).toBe('');
  });
});
