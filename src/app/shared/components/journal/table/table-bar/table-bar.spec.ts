import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../../core/services/auth.service';
import { JournalTableNote } from '../../../../models/journal-api.model';
import { clickAgain, clickOnce } from '../../../../testing/clicks';
import { FakeJournalLive, fakeJournalLive } from '../../../../testing/fake-journal-live';
import { JournalLive } from '../../journal-live.service';
import { TableBar } from './table-bar';

const silas = (since: string): JournalTableNote => ({ pageId: 'silas', kind: 'PERSON', title: 'Silas', since });

describe('TableBar', () => {
  const user = signal({ id: 3 });
  let live: FakeJournalLive;
  let fixture: ComponentFixture<TableBar>;
  let host: HTMLElement;

  function render(note: JournalTableNote | null, campaignId = 7): void {
    fixture = TestBed.createComponent(TableBar);
    fixture.componentRef.setInput('campaignId', campaignId);
    host = fixture.nativeElement;
    document.body.append(host);
    show(note);
  }
  function show(note: JournalTableNote | null): void {
    live.hear({ role: 'PLAYER', table: note ?? undefined });
    fixture.detectChanges();
  }
  function write(text: string, lineId = 'bell'): void {
    live.typedLine.set({ pageId: 's6', lineId, text, live: true });
    fixture.detectChanges();
  }
  function endLine(): void {
    live.typedLine.set(null);
    fixture.detectChanges();
  }
  const liveText = () => host.querySelector('app-journal-live-text');
  const said = () => Array.from(host.querySelectorAll('[role=status]'), each => each.textContent);
  function open(): void {
    link().click();
    fixture.detectChanges();
  }
  const link = () => host.querySelector('a')!;
  const isSmall = () => host.querySelector('.bar')!.classList.contains('is-small');
  function putAway(): void {
    host.querySelector<HTMLElement>('[aria-label="Put away"]')!.click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    user.set({ id: 3 });
    live = fakeJournalLive();
    TestBed.configureTestingModule({ providers: [
      provideRouter([{ path: '**', children: [] }]), { provide: AuthService, useValue: { user } }, { provide: JournalLive, useValue: live },
    ] });
  });

  afterEach(() => {
    vi.useRealTimers();
    host.remove();
  });

  it('is not there while nothing is shown', () => {
    render(null);

    expect(host.querySelector('.bar')).toBeNull();
  });

  it('says what is shown, and leads to the table', () => {
    render(silas('1'));

    expect(link().getAttribute('aria-label')).toBe('On the table: Silas');
    expect(link().getAttribute('href')).toBe('/campaign/7/journal?view=table');
    expect(host.querySelector('[role=status]')!.textContent).toBe('On the table: Silas');
    expect(isSmall()).toBe(false);
  });

  it('leads a GM to the page, who has no table to look at', () => {
    render(silas('1'));
    live.hear({ role: 'GM', table: silas('1') });
    fixture.detectChanges();

    expect(link().getAttribute('href')).toBe('/campaign/7/journal?page=silas');
  });

  it('is only the picture once it was put away, with the focus on it', () => {
    render(silas('1'));
    putAway();

    expect(isSmall()).toBe(true);
    expect(host.querySelector('[aria-label="Put away"]')).toBeNull();
    expect(document.activeElement).toBe(link());
  });

  it('does not put away what has only just taken the place of something else', () => {
    const event = new MouseEvent('click', { bubbles: true, detail: 1 });
    render(silas('1'));
    vi.spyOn(performance, 'now').mockReturnValue(event.timeStamp - 200);
    show(silas('2'));
    vi.restoreAllMocks();
    host.querySelector('[aria-label="Put away"]')!.dispatchEvent(event);
    fixture.detectChanges();

    expect(isSmall()).toBe(false);
  });

  it('is not put away by the tap after one that closed the menu', () => {
    render(silas('1'));
    clickOnce(document.body);
    clickAgain(host.querySelector('[aria-label="Put away"]')!, 'finger');
    fixture.detectChanges();

    expect(isSmall()).toBe(false);
  });

  it('stays the picture for this user on this device, in this campaign', () => {
    render(silas('1'));
    putAway();
    host.remove();
    render(silas('1'));
    expect(isSmall()).toBe(true);

    host.remove();
    render(silas('1'), 8);
    expect(isSmall()).toBe(false);
    user.set({ id: 4 });
    host.remove();
    render(silas('1'));
    expect(isSmall()).toBe(false);
  });

  it('is all there again when the same page is shown another time', () => {
    render(silas('1'));
    putAway();
    show(null);
    show(silas('2'));

    expect(isSmall()).toBe(false);
  });

  describe('while the GM writes live', () => {
    it('has the text in place of what is on the table, and leads to the table', () => {
      render(silas('1'));
      write('Three bells');

      expect(liveText()!.textContent).toBe('LiveThree bells');
      expect(host.querySelector('app-journal-table-label')).toBeNull();
      expect(link().getAttribute('href')).toBe('/campaign/7/journal?view=table');
    });

    it('is there with nothing on the table, and goes with the end of the line', () => {
      render(null);
      write('Three bells');
      expect(liveText()).not.toBeNull();

      endLine();
      expect(host.querySelector('.bar')).toBeNull();
    });

    it('is afterwards what it was before', () => {
      render(silas('1'));
      putAway();
      write('Three bells');
      expect(isSmall()).toBe(false);

      endLine();
      expect(isSmall()).toBe(true);
    });

    it('stays the same element with each letter, and is announced once for each line', () => {
      render(silas('1'));
      write('T');
      const [bar, before] = [host.querySelector('.bar'), said()];
      write('Three bells');

      expect(host.querySelector('.bar')).toBe(bar);
      expect(said()).toEqual(before);
      expect(before).toEqual(['On the table: Silas', 'Live: your GM is writing.']);
      expect(link().getAttribute('aria-label')).toBe('Live: your GM is writing');
    });

    it('can be put away: until its end there is what is on the table, and the next line is there again', () => {
      render(silas('1'));
      write('Three');
      putAway();
      expect(liveText()).toBeNull();
      expect(isSmall()).toBe(false);

      write('Three bells');
      expect(liveText()).toBeNull();
      write('Rain', 'rain');
      expect(liveText()).not.toBeNull();
    });

    it('does not come back with a line that was opened, nor all of what is on the table', () => {
      render(silas('1'));
      write('Three');
      open();
      host.remove();
      render(silas('1'));
      write('Three bells');

      expect(liveText()).toBeNull();
      expect(isSmall()).toBe(true);
    });

    it('is not put away by a tap that was meant for what is on the table', () => {
      const event = new MouseEvent('click', { bubbles: true, detail: 1 });
      render(silas('1'));
      vi.spyOn(performance, 'now').mockReturnValue(event.timeStamp - 200);
      write('Three');
      vi.restoreAllMocks();
      host.querySelector('[aria-label="Put away"]')!.dispatchEvent(event);
      fixture.detectChanges();

      expect(liveText()).not.toBeNull();
    });

    it('does not wait for the end of a line that nobody writes any more', () => {
      vi.useFakeTimers();
      render(silas('1'));
      write('Three');
      vi.advanceTimersByTime(30_000);
      fixture.detectChanges();
      expect(liveText()).toBeNull();

      write('Three bells');
      expect(liveText()).not.toBeNull();
    });
  });
});
