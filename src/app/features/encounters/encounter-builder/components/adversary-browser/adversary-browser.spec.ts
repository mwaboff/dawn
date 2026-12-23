import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { vi } from 'vitest';

import { AdversaryBrowser } from './adversary-browser';
import { AdversaryCard } from '../../../../../shared/components/adversary-card/adversary-card';
import { AdversaryService, PaginatedAdversaries } from '../../../../../shared/services/adversary.service';
import { AdversaryData } from '../../../../../shared/components/adversary-card/adversary-card.model';
import { PreferencesService } from '../../../../../core/services/preferences.service';
import { Subject, of, throwError } from 'rxjs';
import { storeSheetLayout } from '../../../../../shared/testing/sheet-layout.stub';

function buildAdversary(overrides: Partial<AdversaryData> = {}): AdversaryData {
  return { id: 1, name: 'Goblin Scout', tier: 1, adversaryType: 'MINION', ...overrides };
}

describe('AdversaryBrowser', () => {
  let fixture: ComponentFixture<AdversaryBrowser>;
  let component: AdversaryBrowser;
  let adversaryService: AdversaryService;

  /** Renders, lets the filters settle long enough to be requested, and renders the answer. */
  function render(): void {
    fixture.detectChanges();
    vi.advanceTimersByTime(250);
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    storeSheetLayout('classic');
    TestBed.configureTestingModule({
      imports: [AdversaryBrowser],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(AdversaryBrowser);
    component = fixture.componentInstance;
    adversaryService = TestBed.inject(AdversaryService);
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    // PreferencesService persists sheetLayout to localStorage, which jsdom keeps across tests in
    // this file -- without this, a 'beta' test bleeds into the next test's default PreferencesService.
    localStorage.clear();
    vi.useRealTimers();
  });

  it('loads adversaries on init', () => {
    const spy = vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [buildAdversary()], currentPage: 0, totalPages: 1, totalElements: 1 }),
    );

    render();

    expect(spy).toHaveBeenCalled();
    expect(component.adversaries()).toHaveLength(1);
    expect(component.loading()).toBe(false);
  });

  it('sets error and clears loading when the request fails', () => {
    vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(throwError(() => new Error('boom')));

    render();

    expect(component.error()).toBe(true);
    expect(component.loading()).toBe(false);
  });

  it('renders one card per adversary with an aria-labelled Add button', () => {
    vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [buildAdversary({ name: 'Orc Warrior' })], currentPage: 0, totalPages: 1, totalElements: 1 }),
    );

    render();

    const addBtn = fixture.nativeElement.querySelector('.browser__add-btn');
    expect(addBtn.getAttribute('aria-label')).toBe('Add Orc Warrior to the encounter');
  });

  it('emits adversaryAdded when the Add button is clicked', () => {
    const adversary = buildAdversary({ name: 'Orc Warrior' });
    vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [adversary], currentPage: 0, totalPages: 1, totalElements: 1 }),
    );
    const emitted: AdversaryData[] = [];
    component.adversaryAdded.subscribe(a => emitted.push(a));

    render();
    fixture.nativeElement.querySelector('.browser__add-btn').click();

    expect(emitted).toEqual([adversary]);
  });

  it('toggling a tier filters by that tier and resets to page 0', () => {
    const spy = vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [], currentPage: 0, totalPages: 0, totalElements: 0 }),
    );
    render();
    component.page.set(2);

    component.toggleTier(2);
    render();

    expect(component.isTierSelected(2)).toBe(true);
    expect(component.page()).toBe(0);
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ tier: [2] }));
  });

  it('toggling the same tier twice clears it', () => {
    vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [], currentPage: 0, totalPages: 0, totalElements: 0 }),
    );
    render();

    component.toggleTier(3);
    component.toggleTier(3);
    render();

    expect(component.isTierSelected(3)).toBe(false);
  });

  it('supports selecting multiple tiers at once', () => {
    const spy = vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [], currentPage: 0, totalPages: 0, totalElements: 0 }),
    );
    render();

    component.toggleTier(1);
    component.toggleTier(2);
    render();

    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ tier: [1, 2] }));
  });

  it('changing the type select filters by that type', () => {
    const spy = vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [], currentPage: 0, totalPages: 0, totalElements: 0 }),
    );
    render();

    component.onTypeChange({ target: { value: 'SOLO' } } as unknown as Event);
    render();

    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ adversaryType: 'SOLO' }));
  });

  it('shows the empty state when no adversaries match', () => {
    vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [], currentPage: 0, totalPages: 0, totalElements: 0 }),
    );

    render();

    expect(fixture.nativeElement.querySelector('.browser__empty')).toBeTruthy();
  });

  it('changing the page requests that page', () => {
    const spy = vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [buildAdversary()], currentPage: 0, totalPages: 3, totalElements: 30 }),
    );
    render();

    component.onPageChange(1);
    render();

    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
  });

  it('uses the shared themed select for the type filter', () => {
    vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [], currentPage: 0, totalPages: 0, totalElements: 0 }),
    );
    render();

    expect(fixture.nativeElement.querySelector('.browser__type-select').classList.contains('form-select')).toBe(true);
  });

  it('renders each catalog card as whole-card collapsible, so a long page stays scannable', () => {
    vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
      of({ adversaries: [buildAdversary()], currentPage: 0, totalPages: 1, totalElements: 1 }),
    );
    render();

    const card = fixture.debugElement.query(sel => sel.componentInstance instanceof AdversaryCard).componentInstance as AdversaryCard;
    expect(card.collapsible()).toBe(true);
  });

  describe('name search', () => {
    const page = (name: string) =>
      of({ adversaries: [buildAdversary({ name })], currentPage: 0, totalPages: 1, totalElements: 1 });

    function search(term: string): void {
      const box: HTMLInputElement = fixture.nativeElement.querySelector('input[type="search"]');
      box.value = term;
      box.dispatchEvent(new Event('input'));
    }

    it('asks the server for the name once typing pauses, from the first page', () => {
      const spy = vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(page('Orc'));
      render();
      component.page.set(2);

      search('or');
      fixture.detectChanges();
      search('orc ');
      render();

      expect(spy).toHaveBeenCalledTimes(2);
      expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'orc', page: 0 }));
    });

    it('drops the older request, so a slow answer cannot overwrite a newer one', () => {
      const older = new Subject<PaginatedAdversaries>();
      const spy = vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(older);
      render();
      spy.mockReturnValue(page('Newer'));

      component.toggleTier(3);
      fixture.detectChanges();

      expect(older.observed).toBe(false);
      render();
      expect(component.adversaries().map(a => a.name)).toEqual(['Newer']);
    });

    it('loads again after a failed request', () => {
      const spy = vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(throwError(() => new Error('boom')));
      render();
      spy.mockReturnValue(page('Orc'));

      search('orc');
      render();

      expect(component.error()).toBe(false);
      expect(component.adversaries()).toHaveLength(1);
    });
  });

  describe('Add feedback', () => {
    it('flips the Add button to a checkmark after it is clicked', () => {
      const adversary = buildAdversary({ name: 'Orc Warrior' });
      vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
        of({ adversaries: [adversary], currentPage: 0, totalPages: 1, totalElements: 1 }),
      );
      render();

      const addBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.browser__add-btn');
      addBtn.click();
      render();

      expect(addBtn.classList.contains('browser__add-btn--added')).toBe(true);
    });

    it('reverts the Add button back to its default state after the flash window', () => {
      const adversary = buildAdversary({ name: 'Orc Warrior' });
      vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
        of({ adversaries: [adversary], currentPage: 0, totalPages: 1, totalElements: 1 }),
      );
      render();

      const addBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.browser__add-btn');
      addBtn.click();
      vi.advanceTimersByTime(1200);
      render();

      expect(addBtn.classList.contains('browser__add-btn--added')).toBe(false);
    });
  });

  describe('beta sheet layout', () => {
    it('renders classic AdversaryCard rows when classic is chosen', () => {
      vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
        of({ adversaries: [buildAdversary()], currentPage: 0, totalPages: 1, totalElements: 1 }),
      );

      render();

      expect(fixture.nativeElement.querySelector('app-adversary-card')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('app-entity-card')).toBeNull();
    });

    it('switches to compact, expand-on-click EntityCard rows when the sheet layout preference is beta', () => {
      TestBed.inject(PreferencesService).setSheetLayout('beta');
      vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
        of({ adversaries: [buildAdversary({ name: 'Orc Warrior' })], currentPage: 0, totalPages: 1, totalElements: 1 }),
      );

      render();

      const card = fixture.nativeElement.querySelector('app-entity-card');
      expect(card).toBeTruthy();
      expect(card.classList.contains('entity-card--compact')).toBe(true);
      expect(card.textContent).toContain('Orc Warrior');
      expect(fixture.nativeElement.querySelector('app-adversary-card')).toBeNull();
    });

    it('keeps the Add button reachable and working on a compact beta row without expanding it first', () => {
      TestBed.inject(PreferencesService).setSheetLayout('beta');
      vi.spyOn(adversaryService, 'getAdversaries').mockReturnValue(
        of({ adversaries: [buildAdversary({ name: 'Orc Warrior' })], currentPage: 0, totalPages: 1, totalElements: 1 }),
      );
      const emitted: AdversaryData[] = [];
      component.adversaryAdded.subscribe(a => emitted.push(a));

      render();
      const addBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.browser__add-btn');
      addBtn.click();

      expect(emitted.map(a => a.name)).toEqual(['Orc Warrior']);
    });
  });
});
