import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { JournalStatus } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { JournalLink } from './journal-link';

describe('JournalLink', () => {
  let fixture: ComponentFixture<JournalLink>;
  const getStatus = vi.fn();

  function render(answer: Observable<JournalStatus>): HTMLElement {
    getStatus.mockReset().mockReturnValue(answer);
    TestBed.configureTestingModule({
      imports: [JournalLink],
      providers: [provideRouter([]), { provide: JournalService, useValue: { getStatus } }],
    });
    fixture = TestBed.createComponent(JournalLink);
    fixture.componentRef.setInput('campaignId', 7);
    fixture.detectChanges();
    return fixture.nativeElement;
  }
  const status = (hasNews: boolean) => of<JournalStatus>({ role: 'PLAYER', revision: 'r1', hasNews });

  it('leads to the campaign\'s Journal', () => {
    const link = render(status(false)).querySelector('a')!;

    expect(link.getAttribute('href')).toBe('/campaign/7/journal');
    expect(link.querySelector('app-journal-dot')).toBeNull();
  });

  it('has a dot while something is new', () => {
    expect(render(status(true)).querySelector('app-journal-dot')).not.toBeNull();
  });

  it('goes with the character to another campaign', () => {
    const link = render(status(true));
    fixture.componentRef.setInput('campaignId', 8);
    fixture.detectChanges();

    expect(getStatus.mock.calls).toEqual([[7], [8]]);
    expect(link.querySelector('a')!.getAttribute('href')).toBe('/campaign/8/journal');
  });

  it('has what is on the table with it', () => {
    const table = { pageId: 'silas', kind: 'PERSON', title: 'Silas', since: '1' } as const;
    const bar = render(of<JournalStatus>({ role: 'PLAYER', revision: 'r1', hasNews: false, table })).querySelector('app-journal-table-bar a')!;

    expect(bar.getAttribute('href')).toBe('/campaign/7/journal?view=table');
  });

  it.each([404, 500])('is not there without an answer: %i', code => {
    expect(render(throwError(() => new HttpErrorResponse({ status: code }))).querySelector('a')).toBeNull();
  });
});
