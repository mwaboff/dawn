import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { JournalStatus } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { JournalLink } from './journal-link';

describe('JournalLink', () => {
  function render(answer: Observable<JournalStatus>): HTMLElement {
    TestBed.configureTestingModule({
      imports: [JournalLink],
      providers: [provideRouter([]), { provide: JournalService, useValue: { getStatus: () => answer } }],
    });
    const fixture: ComponentFixture<JournalLink> = TestBed.createComponent(JournalLink);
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

  it.each([404, 500])('is not there without an answer: %i', code => {
    expect(render(throwError(() => new HttpErrorResponse({ status: code }))).querySelector('a')).toBeNull();
  });
});
