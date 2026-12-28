import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { JournalService } from '../../../services/journal.service';
import { ScreenLayout } from '../../../services/screen-layout.service';
import { fakeJournalLive } from '../../../testing/fake-journal-live';
import { FakeJournalServer } from '../../../testing/fake-journal-server';
import { JournalLive } from '../journal-live.service';
import { JournalStore } from '../journal-store.service';
import { GameTable } from './game-table.service';
import { TableLayout } from './table-layout';

describe('TableLayout', () => {
  const [isPhone, mayWrite, isListOpen, isTonightOpen] = [signal(true), signal(true), signal(false), signal(false)];
  let layout: TableLayout;

  beforeEach(() => {
    [isPhone, mayWrite].forEach(is => is.set(true));
    [isListOpen, isTonightOpen].forEach(is => is.set(false));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { user: signal({ id: 3 }) } },
        { provide: JournalService, useValue: new FakeJournalServer() },
        { provide: JournalLive, useValue: fakeJournalLive() },
        { provide: ScreenLayout, useValue: { isPhone } },
        GameTable, JournalStore,
      ],
    });
    layout = TestBed.runInInjectionContext(() => new TableLayout({
      campaignId: signal(7), source: signal({ role: 'gm' }), width: signal(390), mayWrite, isListOpen, isTableOpen: signal(false), isTonightOpen, main: signal(undefined), openMapId: signal(null),
    }));
  });

  it('has the strip for a GM on a phone above the list and above tonight’s session, not above another page', () => {
    expect(layout.hasStrip()).toBe(false);
    isListOpen.set(true);
    expect(layout.hasStrip()).toBe(true);
    isListOpen.set(false);
    isTonightOpen.set(true);
    expect(layout.hasStrip()).toBe(true);

    isPhone.set(false);
    expect(layout.hasStrip()).toBe(false);
  });

  it('has no strip where nothing can be written any more', () => {
    isListOpen.set(true);
    mayWrite.set(false);

    expect(layout.hasStrip()).toBe(false);
  });
});
