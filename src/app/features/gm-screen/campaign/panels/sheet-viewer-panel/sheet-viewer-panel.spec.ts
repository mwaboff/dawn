import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { CampaignResponse } from '../../../../../shared/models/campaign-api.model';
import { DomainCardResponse } from '../../../../../shared/models/domain-card-api.model';
import { FeatureActionResponse } from '../../../../../shared/models/feature-action-api.model';
import { action, modify, saved, studyChoice } from '../../../../character-sheet-beta/utils/actions/testing/action-fixtures';
import { CharacterSheetResponse } from '../../../../create-character/models/character-sheet-api.model';
import { CampaignLive } from '../../campaign-live.service';
import { GmScreenContext } from '../../gm-screen-context.service';
import { PartySheets } from '../../party-sheets.service';
import { SheetViewerPanel } from './sheet-viewer-panel';

const BASE_URL = 'http://localhost:8080/api/dh/character-sheets';
const BRENNA_URL = `${BASE_URL}/42`;
const MARROW_URL = `${BASE_URL}/43`;

function campaign(): CampaignResponse {
  return {
    id: 7,
    name: 'The Hollow Road',
    creatorId: 1,
    gameMasterIds: [1],
    playerIds: [],
    pendingCharacterSheetIds: [],
    playerCharacterIds: [42],
    playerCharacters: [
      { id: 42, name: 'Brenna', level: 3, ownerId: 2, createdAt: '', lastModifiedAt: '' },
    ],
    nonPlayerCharacterIds: [43],
    nonPlayerCharacters: [
      { id: 43, name: 'Old Marrow', level: 1, ownerId: 1, createdAt: '', lastModifiedAt: '' },
    ],
    fear: 0,
    isEnded: false,
    createdAt: '',
    lastModifiedAt: '',
  };
}

function sheet(id = 42, name = 'Brenna'): CharacterSheetResponse {
  return {
    id,
    name,
    level: 3,
    evasion: 11,
    armorMax: 6,
    armorMarked: 1,
    majorDamageThreshold: 8,
    severeDamageThreshold: 16,
    agilityModifier: 2,
    agilityMarked: false,
    strengthModifier: 0,
    strengthMarked: false,
    finesseModifier: 1,
    finesseMarked: false,
    instinctModifier: -1,
    instinctMarked: false,
    presenceModifier: 1,
    presenceMarked: false,
    knowledgeModifier: 0,
    knowledgeMarked: false,
    hitPointMax: 7,
    hitPointMarked: 2,
    stressMax: 6,
    stressMarked: 1,
    hopeMax: 6,
    hopeMarked: 4,
    gold: 3,
    ownerId: 2,
    communityCardIds: [],
    ancestryCardIds: [],
    subclassCardIds: [],
    domainCardIds: [],
    proficiency: 2,
    equippedDomainCardIds: [],
    vaultDomainCardIds: [],
    experienceIds: [],
    createdAt: '',
    lastModifiedAt: '',
  };
}

describe('SheetViewerPanel', () => {
  let fixture: ComponentFixture<SheetViewerPanel>;
  let component: SheetViewerPanel;
  let httpMock: HttpTestingController;
  let party: PartySheets;

  /** Answers the first load, so each test starts from loaded vitals. */
  const flushAll = () => {
    httpMock.expectOne(r => r.url === BRENNA_URL).flush(sheet());
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SheetViewerPanel],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), GmScreenContext, PartySheets,
        { provide: CampaignLive, useValue: { connection: signal('live'), lastChecked: signal(0), checkingNow: signal(false) } },
      ],
    });
    TestBed.inject(GmScreenContext).setCampaign(campaign());
    party = TestBed.inject(PartySheets);
    party.loadChanged();
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SheetViewerPanel);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    httpMock.verify();
  });

  it('groups player characters and NPCs', () => {
    flushAll();
    expect(component.groups().map(g => g.label)).toEqual(['Player characters', 'NPCs']);
    expect(component.groups()[0].members.map(m => m.name)).toEqual(['Brenna']);
  });

  it('shows each member with vitals on the roster row', () => {
    flushAll();
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Brenna');
    expect(text).toContain('Old Marrow');
    // Evasion, HP marked and Stress read straight off the row -- no expansion needed.
    expect(text).toContain('11');
    expect(text).toContain('2/7');
    expect(text).toContain('1/6');
  });

  describe('card bonuses', () => {
    const add = (target: string, value: number) => modify({ target, operation: 'ADD', value });
    const card = (id: number, only: FeatureActionResponse) => ({
      id, name: `Card ${id}`, associatedDomain: { name: 'Ember' }, features: [{ id, description: 'Invented.', actions: [only] }],
    }) as unknown as DomainCardResponse;

    function flushBrennaWith(extra: Partial<CharacterSheetResponse>): void {
      httpMock.expectOne(r => r.url === BRENNA_URL).flush({ ...sheet(), ...extra });
      httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
      fixture.detectChanges();
    }

    it('counts effects that are on and bonuses that depend on the loadout', () => {
      const effect = action([add('EVASION', 2), add('STRESS_MAX', 1)], { actionType: 'TOGGLE' });
      const oath = action([add('SEVERE_DAMAGE_THRESHOLD', 4)], {
        id: 42, actionType: 'PASSIVE', synergyGate: { domainId: 1, domain: 'Ember', minCount: 2 },
      });
      flushBrennaWith({
        domainCards: [card(7, effect), card(8, oath)],
        equippedDomainCardIds: [7, 8],
        featureActionStates: [saved({ active: true })],
      });

      const vitals = Array.from<HTMLElement>(fixture.nativeElement.querySelector('.stat-row__vitals').querySelectorAll('b'));
      expect(vitals.map(({ textContent }) => textContent)).toEqual(['13', '2/7', '1/7', '4/6', '3/10']);
    });

    it('raises the Experience chosen on a card, and lists Experiences in the sheet’s order', () => {
      flushBrennaWith({
        experiences: [{ id: 12, description: 'Night Watch', modifier: 3 }, { id: 11, description: 'Sailor', modifier: 2 }],
        domainCards: [card(7, studyChoice)],
        vaultDomainCardIds: [7],
        featureActionStates: [saved({ chosenOptions: ['deep'], experienceIds: [12] })],
      } as unknown as Partial<CharacterSheetResponse>);

      const experiences = fixture.nativeElement.querySelector('#party-detail-42 .gm-panel__list').textContent;
      expect(experiences).toMatch(/Sailor \(\+2\).*Night Watch \(\+6\)/);
    });
  });

  it('keeps the detail block collapsed until a row is opened', () => {
    flushAll();
    const detail = fixture.nativeElement.querySelector('#party-detail-42') as HTMLElement;
    expect(detail.hidden).toBe(true);

    fixture.nativeElement.querySelector('.stat-row__toggle').click();
    fixture.detectChanges();
    expect(detail.hidden).toBe(false);
    expect(component.isExpanded(42)).toBe(true);
  });

  it('opens one row at a time', () => {
    flushAll();
    component.toggle(42);
    component.toggle(43);
    expect(component.isExpanded(42)).toBe(false);
    expect(component.isExpanded(43)).toBe(true);
  });

  it('marks the one value that changed, and leaves the open row and the focus alone', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    flushAll();
    const row: HTMLElement = fixture.nativeElement.querySelector('.stat-row__item');
    const toggle = row.querySelector<HTMLButtonElement>('.stat-row__toggle')!;
    document.body.append(fixture.nativeElement);
    toggle.click();
    toggle.focus();
    const values = Array.from(row.querySelectorAll('.stat-row__vital b'));
    const flashes = values.map(value => (value.animate = vi.fn()));

    party.loadAll().subscribe();
    httpMock.expectOne(r => r.url === BRENNA_URL).flush({ ...sheet(), hitPointMarked: 5 });
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();

    expect(flashes.map(flash => flash.mock.calls.length)).toEqual([0, 1, 0, 0, 0]);
    expect(values[1].textContent).toBe('5/7');
    expect(values.every(value => value.isConnected)).toBe(true);
    expect(component.isExpanded(42)).toBe(true);
    expect(document.activeElement).toBe(toggle);
  });

  it('keeps the old vitals when a refresh fails, and says so until one works', () => {
    flushAll();
    party.loadAll().subscribe();
    httpMock.expectOne(r => r.url === BRENNA_URL).flush('boom', { status: 500, statusText: 'Server Error' });
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.stat-row__vitals').textContent).toContain('2/7');
    expect(fixture.nativeElement.textContent).toContain("Couldn't refresh");

    party.loadAll().subscribe();
    flushAll();
    expect(fixture.nativeElement.textContent).not.toContain("Couldn't refresh");
  });

  it('marks only the failed member unavailable and leaves the rest usable', () => {
    httpMock
      .expectOne(r => r.url === BRENNA_URL)
      .flush('boom', { status: 500, statusText: 'Server Error' });
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();

    expect(component.hasFailed(42)).toBe(true);
    expect(component.hasFailed(43)).toBe(false);
    expect(component.sheetFor(43)?.name).toBe('Old Marrow');
    expect(fixture.nativeElement.textContent).toContain('Vitals unavailable');
  });

  it('shows an unavailable marker, not a fabricated 0, for a restricted equipped armor\'s thresholds', () => {
    httpMock.expectOne(r => r.url === BRENNA_URL).flush({
      ...sheet(),
      inventoryArmors: [{
        id: 200, armorId: 20, equipped: true,
        armor: { id: 20, name: 'ignored', restricted: true, expansionName: 'Hope & Fear' },
      }],
    });
    httpMock.expectOne(r => r.url === MARROW_URL).flush(sheet(43, 'Old Marrow'));
    fixture.detectChanges();

    const rows = Array.from(fixture.nativeElement.querySelectorAll('.stat-row__vital')) as HTMLElement[];
    const majSevRow = rows.find(r => r.textContent?.includes('Maj / Sev'));
    expect(majSevRow?.querySelector('b')?.textContent?.trim()).toBe('—/—');
    expect(majSevRow?.querySelector('b')?.getAttribute('aria-label')).toContain('unavailable');
  });

  it('tells the GM when the campaign has no characters', () => {
    flushAll();
    TestBed.inject(GmScreenContext).setCampaign({
      ...campaign(),
      playerCharacters: [],
      nonPlayerCharacters: [],
    });
    fixture.detectChanges();

    expect(component.hasMembers()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('No characters have joined');
  });
});
