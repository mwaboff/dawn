import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../../core/services/auth.service';
import { JournalTableNote } from '../../../../models/journal-api.model';
import { clickAgain, clickOnce } from '../../../../testing/clicks';
import { TableBar } from './table-bar';

const silas = (since: string): JournalTableNote => ({ pageId: 'silas', kind: 'PERSON', title: 'Silas', since });

describe('TableBar', () => {
  const user = signal({ id: 3 });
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
    fixture.componentRef.setInput('note', note);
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
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: { user, isAdmin: signal(false) } }] });
  });

  afterEach(() => host.remove());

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
    fixture.componentRef.setInput('isGm', true);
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
});
