import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { JournalService } from '../../../services/journal.service';
import { journalPage } from '../../../testing/journal-samples';
import { PageView } from './page-view';

@Component({
  imports: [PageView],
  template: `
    <app-journal-page-view [campaignId]="7" [page]="page" [pages]="[]" [partControl]="control" />
    <ng-template #control let-part><button type="button">Who sees {{ part.id }}</button></ng-template>
  `,
})
class Host {
  readonly page = journalPage('silas', {
    parts: [{ id: 'one', heading: 'A debt', text: 'One', forYou: false }, { id: 'two', text: 'Two', forYou: false }],
  });
}

describe('PageView', () => {
  it('has room for a control on every part, beside the heading if there is one', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: JournalService, useValue: {} }] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();

    const tops = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.part__top'), top => top.textContent!.trim());
    expect(tops).toEqual(['A debtWho sees one', 'Who sees two']);
  });
});
