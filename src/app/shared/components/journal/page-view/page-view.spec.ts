import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { JournalService } from '../../../services/journal.service';
import { fakeJournalLive } from '../../../testing/fake-journal-live';
import { journalPage } from '../../../testing/journal-samples';
import { JournalLive } from '../journal-live.service';
import { MapView } from '../map/map-view/map-view';
import { PageView, ReadablePage } from './page-view';

@Component({
  imports: [PageView],
  template: `
    <app-journal-page-view [campaignId]="7" [page]="page()" [pages]="[]" [partControl]="control" (go)="went($event)" />
    <ng-template #control let-part><button type="button">Who sees {{ part.id }}</button></ng-template>
  `,
})
class Host {
  readonly went = vi.fn();
  readonly page = signal<ReadablePage>(journalPage('silas', {
    parts: [{ id: 'one', heading: 'A debt', text: 'One', forYou: false }, { id: 'two', text: 'Two', forYou: false }],
  }));
}

describe('PageView', () => {
  it('has room for a control on every part, beside the heading if there is one', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: JournalService, useValue: {} }] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();

    const tops = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.part__top'), top => top.textContent!.trim());
    expect(tops).toEqual(['A debtWho sees one', 'Who sees two']);
  });

  it('says only once it is loaded whether the page itself is what not everyone has', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: JournalService, useValue: {} }] });
    const fixture = TestBed.createComponent(Host);
    const text = async (page: ReadablePage) => {
      fixture.componentInstance.page.set(page);
      await fixture.whenStable();
      return (fixture.nativeElement as HTMLElement).textContent;
    };

    expect(await text({ id: 'silas', kind: 'PERSON', title: 'Silas', forYou: true })).not.toContain('Not everyone has this');
    expect(await text(journalPage('silas', { forYou: true }))).toContain('Not everyone has this');
  });

  it('gives a map its pins, their pages and who has it', async () => {
    const journal = { pictureUrl: (_: number, id: string) => id, sendPing: () => of(undefined) };
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: JournalService, useValue: journal }, { provide: JournalLive, useValue: fakeJournalLive() }] });
    const fixture = TestBed.createComponent(Host);
    const link = { id: 'inn', kind: 'PLACE' as const, title: 'The Long Table' };
    fixture.componentInstance.page.set({
      ...journalPage('town', { kind: 'MAP', picture: { id: 'picture', title: '', width: 400, height: 300 }, pins: [{ id: 'p1', x: .5, y: .5, label: 'The inn', sign: 'INN', forYou: false, link }] }),
      audience: { kind: 'GM' },
    });
    await fixture.whenStable();
    const press = async (selector: string) => {
      document.querySelector<HTMLElement>(selector)!.click();
      await fixture.whenStable();
    };

    await press('[data-pin="p1"]');
    await press('.popover .btn--primary');
    expect(fixture.componentInstance.went).toHaveBeenCalledExactlyOnceWith({ kind: 'page', pageId: 'inn' });

    await press('.popover .btn--secondary');
    expect(document.querySelector('app-journal-map-view .message')!.textContent).toBe('The players don’t have this map.');
  });

  it('begins anew with another map, but not when the same one has changed', async () => {
    const pictureUrl = (_: number, id: string) => id;
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: JournalService, useValue: { pictureUrl } }, { provide: JournalLive, useValue: fakeJournalLive() }] });
    const fixture = TestBed.createComponent(Host);
    const map = async (id: string, title: string) => {
      fixture.componentInstance.page.set(journalPage(id, { title, kind: 'MAP', picture: { id: 'picture', title: '', width: 400, height: 300 }, pins: [], parts: [] }));
      await fixture.whenStable();
      return fixture.debugElement.query(By.directive(MapView)).componentInstance as MapView;
    };
    const town = await map('town', 'The town');

    expect(await map('town', 'Highwater')).toBe(town);
    expect(await map('region', 'The coast')).not.toBe(town);
  });
});
