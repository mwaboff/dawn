import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { NEVER } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { JournalService } from '../../../services/journal.service';
import { journalPage } from '../../../testing/journal-samples';
import { JournalLive } from '../journal-live.service';
import { MapView } from '../map/map-view/map-view';
import { PageView, ReadablePage } from './page-view';

@Component({
  imports: [PageView],
  template: `
    <app-journal-page-view [campaignId]="7" [page]="page()" [pages]="[]" [partControl]="control" />
    <ng-template #control let-part><button type="button">Who sees {{ part.id }}</button></ng-template>
  `,
})
class Host {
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

  it('begins anew with another map, but not when the same one has changed', async () => {
    const pictureUrl = (_: number, id: string) => id;
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: JournalService, useValue: { pictureUrl } }, { provide: JournalLive, useValue: { pings: NEVER } }] });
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
