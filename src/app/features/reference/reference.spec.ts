import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, ActivatedRoute, Router } from '@angular/router';
import { of, throwError, Subject } from 'rxjs';
import { Reference } from './reference';
import { SearchService } from '../../shared/services/search.service';
import { DomainService } from '../../shared/services/domain.service';
import { ExpansionService } from '../../shared/services/expansion.service';
import { ClassService } from '../../shared/services/class.service';
import { CodexBrowseService } from '../../shared/services/codex-browse.service';
import { AuthService } from '../../core/services/auth.service';
import { SearchResponse } from '../../shared/models/search.model';

const MOCK_SEARCH_RESPONSE: SearchResponse = {
  results: [], totalElements: 0, totalPages: 0, currentPage: 0, pageSize: 20, query: 'test',
};

const MOCK_BROWSE_RESULT = {
  cards: [], adversaries: [], currentPage: 0, totalPages: 1, totalElements: 0,
};

const MOCK_DOMAIN_LIST = {
  cards: [
    { id: 11, name: 'Arcana', description: '', cardType: 'domain' as const },
    { id: 12, name: 'Blade', description: '', cardType: 'domain' as const },
    { id: 13, name: 'Midnight', description: '', cardType: 'domain' as const },
  ],
  currentPage: 0, totalPages: 1, totalElements: 3,
};

function buildTestBed(queryParams: Record<string, string> = {}) {
  const searchSpy = { search: vi.fn().mockReturnValue(of(MOCK_SEARCH_RESPONSE)) };
  const browseSpy = { browse: vi.fn().mockReturnValue(of(MOCK_BROWSE_RESULT)) };
  const domainSpy = { getDomainsPaginated: vi.fn().mockReturnValue(of(MOCK_DOMAIN_LIST)) };
  const expansionSpy = { getExpansions: vi.fn().mockReturnValue(of([{ id: 1, name: 'Core Set' }])) };
  const classSpy = { getClassOptions: vi.fn().mockReturnValue(of([{ id: 1, label: 'Warrior' }, { id: 2, label: 'Bard' }])) };
  const routeStub = { snapshot: { queryParams } };

  TestBed.configureTestingModule({
    imports: [Reference],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: SearchService, useValue: searchSpy },
      { provide: CodexBrowseService, useValue: browseSpy },
      { provide: DomainService, useValue: domainSpy },
      { provide: ExpansionService, useValue: expansionSpy },
      { provide: ClassService, useValue: classSpy },
      { provide: ActivatedRoute, useValue: routeStub },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  return { searchSpy, browseSpy, domainSpy, expansionSpy, classSpy, router };
}

describe('Reference', () => {
  let fixture: ComponentFixture<Reference>;
  let component: Reference;
  let searchSpy: { search: ReturnType<typeof vi.fn> };
  let browseSpy: { browse: ReturnType<typeof vi.fn> };
  let domainSpy: { getDomainsPaginated: ReturnType<typeof vi.fn> };
  let router: Router;

  beforeEach(async () => {
    const spies = buildTestBed();
    searchSpy = spies.searchSpy;
    browseSpy = spies.browseSpy;
    domainSpy = spies.domainSpy;
    router = spies.router;

    fixture = TestBed.createComponent(Reference);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('defaults filters to { isOfficial: true } so Official content is the initial filter', () => {
    expect(component.filters()).toEqual({ isOfficial: true });
  });

  it('loads expansionOptions from the ExpansionService on init', () => {
    expect(component.expansionOptions()).toEqual([{ value: '1', label: 'Core Set' }]);
  });

  describe('viewMode computation', () => {
    it('returns landing when query and activeType are both empty', () => {
      expect(component.viewMode()).toBe('landing');
    });

    it('returns mixedSearch when query is set and no type is selected', () => {
      component.query.set('flame');
      expect(component.viewMode()).toBe('mixedSearch');
    });

    it('returns focusedSearch when query and activeType are both set', () => {
      component.query.set('flame');
      component.activeType.set('WEAPON');
      expect(component.viewMode()).toBe('focusedSearch');
    });

    it('returns focusedBrowse when activeType is set but query is empty', () => {
      component.activeType.set('WEAPON');
      expect(component.viewMode()).toBe('focusedBrowse');
    });

    it('returns landing when query is whitespace-only and no type', () => {
      component.query.set('   ');
      expect(component.viewMode()).toBe('landing');
    });

    it('transitions from mixedSearch to landing when query cleared', () => {
      component.query.set('flame');
      expect(component.viewMode()).toBe('mixedSearch');
      component.query.set('');
      expect(component.viewMode()).toBe('landing');
    });

    it('transitions from focusedSearch to focusedBrowse when query cleared', () => {
      component.query.set('flame');
      component.activeType.set('WEAPON');
      expect(component.viewMode()).toBe('focusedSearch');
      component.query.set('');
      expect(component.viewMode()).toBe('focusedBrowse');
    });

    it('transitions from focusedBrowse to landing when type cleared', () => {
      component.activeType.set('WEAPON');
      expect(component.viewMode()).toBe('focusedBrowse');
      component.activeType.set(null);
      expect(component.viewMode()).toBe('landing');
    });
  });

  describe('search debounce and min-length gating', () => {
    it('does not call SearchService before 250ms debounce', () => {
      vi.useFakeTimers();
      component.query.set('sword');
      fixture.detectChanges();
      vi.advanceTimersByTime(100);
      expect(searchSpy.search).not.toHaveBeenCalled();
    });

    it('calls SearchService after 250ms debounce with 3+ char query', () => {
      vi.useFakeTimers();
      component.query.set('sword');
      fixture.detectChanges();
      vi.advanceTimersByTime(250);
      expect(searchSpy.search).toHaveBeenCalledWith(expect.objectContaining({ q: 'sword' }));
    });

    it('does not call SearchService when query is fewer than 3 chars', () => {
      vi.useFakeTimers();
      component.query.set('sw');
      fixture.detectChanges();
      vi.advanceTimersByTime(250);
      expect(searchSpy.search).not.toHaveBeenCalled();
    });

    it('does not call SearchService when query is exactly 2 chars', () => {
      vi.useFakeTimers();
      component.query.set('ab');
      fixture.detectChanges();
      vi.advanceTimersByTime(500);
      expect(searchSpy.search).not.toHaveBeenCalled();
    });

    it('calls SearchService when query is exactly 3 chars', () => {
      vi.useFakeTimers();
      component.query.set('abc');
      fixture.detectChanges();
      vi.advanceTimersByTime(250);
      expect(searchSpy.search).toHaveBeenCalledOnce();
    });

    it('debounces rapid successive inputs to a single call', () => {
      vi.useFakeTimers();
      component.query.set('s');
      fixture.detectChanges();
      vi.advanceTimersByTime(50);
      component.query.set('sw');
      fixture.detectChanges();
      vi.advanceTimersByTime(50);
      component.query.set('sword');
      fixture.detectChanges();
      vi.advanceTimersByTime(250);
      expect(searchSpy.search).toHaveBeenCalledOnce();
    });
  });

  describe('focusedBrowse — immediate CodexBrowseService dispatch', () => {
    it('calls CodexBrowseService immediately (no debounce) when type is set and query empty', () => {
      vi.useFakeTimers();
      component.activeType.set('WEAPON');
      fixture.detectChanges();
      vi.advanceTimersByTime(0);
      expect(browseSpy.browse).toHaveBeenCalledWith('WEAPON', { isOfficial: true }, 0);
    });

    it('passes current filters to browse service', () => {
      component.filters.set({ tier: 2 });
      component.activeType.set('WEAPON');
      fixture.detectChanges();
      expect(browseSpy.browse).toHaveBeenCalledWith('WEAPON', { tier: 2 }, 0);
    });

    it('passes current page to browse service', () => {
      component.currentPage.set(2);
      component.activeType.set('WEAPON');
      fixture.detectChanges();
      expect(browseSpy.browse).toHaveBeenCalledWith('WEAPON', { isOfficial: true }, 2);
    });

    it('does not call SearchService in focusedBrowse mode', () => {
      component.activeType.set('ARMOR');
      fixture.detectChanges();
      expect(searchSpy.search).not.toHaveBeenCalled();
    });
  });

  describe('unbrowsable types (QUESTION/SUBCLASS_PATH/EXPANSION/ENCOUNTER/CARD_COST_TAG)', () => {
    // These five SearchableEntityTypes are indexed/searchable but have no per-type browse
    // endpoint in CodexBrowseService. Reaching focusedBrowse mode with one of them (e.g. via
    // "View all" on a mixed-search section, or a hand-crafted `?type=QUESTION` URL) previously
    // cast unconditionally to BrowsableType and called browseService.browse(), whose switch has
    // no matching case -- falling through to `undefined` and throwing on `.pipe()`.
    it('does not call CodexBrowseService.browse for a type with no browse endpoint', () => {
      component.activeType.set('QUESTION');
      fixture.detectChanges();
      expect(browseSpy.browse).not.toHaveBeenCalled();
    });

    it('does not throw when activeType is set to an unbrowsable type', () => {
      expect(() => {
        component.activeType.set('QUESTION');
        fixture.detectChanges();
      }).not.toThrow();
    });

    it('sets the error state instead of crashing for an unbrowsable type', () => {
      component.activeType.set('QUESTION');
      fixture.detectChanges();
      expect(component.error()).toBe(true);
      expect(component.browseResult()).toBeNull();
    });

    it('reaches the same guarded path via onViewAll (simulating a "View all" click)', () => {
      component.onViewAll('QUESTION');
      fixture.detectChanges();
      expect(browseSpy.browse).not.toHaveBeenCalled();
      expect(component.error()).toBe(true);
    });

    it.each(['SUBCLASS_PATH', 'EXPANSION', 'ENCOUNTER', 'CARD_COST_TAG'] as const)(
      'does not call browse or throw for %s',
      (type) => {
        expect(() => {
          component.activeType.set(type);
          fixture.detectChanges();
        }).not.toThrow();
        expect(browseSpy.browse).not.toHaveBeenCalled();
      },
    );
  });

  describe('FEATURE browse type (MODERATOR+ gated)', () => {
    // FEATURE has a working CodexBrowseService arm but is deliberately absent from
    // BROWSABLE_TYPES (no clickable category, no "View all" section), so the only way to
    // reach it is a hand-crafted `?type=FEATURE` URL. The backend restricts the standalone
    // feature endpoints to MODERATOR+, so below that role this must behave like "no active
    // type" rather than firing a request that would 403.
    it('does not call CodexBrowseService.browse for FEATURE when the user is not a moderator', () => {
      component.activeType.set('FEATURE');
      fixture.detectChanges();
      expect(browseSpy.browse).not.toHaveBeenCalled();
    });

    it('does not set the error state for FEATURE when the user is not a moderator', () => {
      component.activeType.set('FEATURE');
      fixture.detectChanges();
      expect(component.error()).toBe(false);
      expect(component.browseResult()).toBeNull();
    });

    it('calls CodexBrowseService.browse for FEATURE when the user is a moderator or above', () => {
      // isModerator() is true for MODERATOR, ADMIN, and OWNER alike (see AuthService); the
      // component only ever consults this one computed, so a single case covers all three.
      vi.spyOn(TestBed.inject(AuthService), 'isModerator').mockReturnValue(true);
      component.activeType.set('FEATURE');
      fixture.detectChanges();
      expect(browseSpy.browse).toHaveBeenCalledWith('FEATURE', { isOfficial: true }, 0);
    });
  });

  describe('isSectionBrowsable', () => {
    it('returns true for a type with a real browse endpoint', () => {
      expect(component.isSectionBrowsable('WEAPON')).toBe(true);
    });

    it.each(['SUBCLASS_PATH', 'EXPANSION', 'ENCOUNTER', 'QUESTION', 'CARD_COST_TAG'] as const)(
      'returns false for %s so "View all" is not offered in the template',
      (type) => {
        expect(component.isSectionBrowsable(type)).toBe(false);
      },
    );
  });

  describe('landing state', () => {
    it('clears results signal when returning to landing', () => {
      component.query.set('sword');
      component.query.set('');
      fixture.detectChanges();
      expect(component.results()).toEqual([]);
    });

    it('clears browseResult when returning to landing', () => {
      component.activeType.set('WEAPON');
      fixture.detectChanges();
      component.activeType.set(null);
      fixture.detectChanges();
      expect(component.browseResult()).toBeNull();
    });

    it('does not call any service in landing state', () => {
      expect(searchSpy.search).not.toHaveBeenCalled();
      expect(browseSpy.browse).not.toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('sets error signal true when SearchService fails', () => {
      vi.useFakeTimers();
      searchSpy.search.mockReturnValue(throwError(() => new Error('Network error')));
      component.query.set('sword');
      fixture.detectChanges();
      vi.advanceTimersByTime(250);
      expect(component.error()).toBe(true);
      expect(component.loading()).toBe(false);
    });

    it('sets error signal true when CodexBrowseService fails', () => {
      browseSpy.browse.mockReturnValue(throwError(() => new Error('Network error')));
      component.activeType.set('WEAPON');
      fixture.detectChanges();
      expect(component.error()).toBe(true);
      expect(component.loading()).toBe(false);
    });
  });

  describe('URL sync', () => {
    it('calls router.navigate with q param when query changes', () => {
      component.onQueryChanged('flame');
      expect(router.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: expect.objectContaining({ q: 'flame' }),
          queryParamsHandling: 'merge',
        })
      );
    });

    it('sets q to null when query is cleared', () => {
      component.onQueryChanged('');
      expect(router.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: expect.objectContaining({ q: null }) })
      );
    });

    it('syncs type param when type is selected', () => {
      component.onTypeSelected('WEAPON');
      expect(router.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: expect.objectContaining({ type: 'WEAPON' }) })
      );
    });

    it('sets type to null when type is cleared', () => {
      component.onTypeSelected(null);
      expect(router.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: expect.objectContaining({ type: null }) })
      );
    });

    it('syncs page param when page > 0', () => {
      component.onPageChanged(3);
      expect(router.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: expect.objectContaining({ page: 3 }) })
      );
    });

    it('sets page to null when page is 0', () => {
      component.onPageChanged(0);
      expect(router.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: expect.objectContaining({ page: null }) })
      );
    });

    it('serializes non-empty filters as JSON string', () => {
      component.onFiltersChanged({ tier: 2 });
      expect(router.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: expect.objectContaining({ filters: JSON.stringify({ tier: 2 }) }),
        })
      );
    });

    it('sets filters to null when filters are empty', () => {
      component.onFiltersChanged({});
      expect(router.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: expect.objectContaining({ filters: null }) })
      );
    });
  });

  describe('URL initial state hydration', () => {
    it('reads query, type, and page from route snapshot on init', () => {
      expect(component.query()).toBe('');
      expect(component.activeType()).toBeNull();
      expect(component.currentPage()).toBe(0);
    });
  });

  describe('filter auto-promotion (mixedSearch → focusedSearch)', () => {
    it('promotes to ADVERSARY when adversaryType filter applied in mixed search', () => {
      component.query.set('dragon');
      expect(component.viewMode()).toBe('mixedSearch');
      component.onFiltersChanged({ adversaryType: 'BOSS' });
      expect(component.activeType()).toBe('ADVERSARY');
      expect(component.viewMode()).toBe('focusedSearch');
    });

    it('promotes to WEAPON when trait filter applied in mixed search', () => {
      component.query.set('flame');
      component.onFiltersChanged({ trait: 'AGILITY' });
      expect(component.activeType()).toBe('WEAPON');
    });

    it('promotes to WEAPON when range filter applied in mixed search', () => {
      component.query.set('flame');
      component.onFiltersChanged({ range: 'MELEE' });
      expect(component.activeType()).toBe('WEAPON');
    });

    it('promotes to WEAPON when burden filter applied in mixed search', () => {
      component.query.set('flame');
      component.onFiltersChanged({ burden: 'ONE_HANDED' });
      expect(component.activeType()).toBe('WEAPON');
    });

    it('promotes to LOOT when isConsumable filter applied in mixed search', () => {
      component.query.set('potion');
      component.onFiltersChanged({ isConsumable: true });
      expect(component.activeType()).toBe('LOOT');
    });

    it('promotes to DOMAIN_CARD when domainCardType filter applied in mixed search', () => {
      component.query.set('ability');
      component.onFiltersChanged({ domainCardType: 'SPELL' });
      expect(component.activeType()).toBe('DOMAIN_CARD');
    });

    it('promotes to DOMAIN_CARD when level filter applied in mixed search', () => {
      component.query.set('ember');
      component.onFiltersChanged({ level: 5 });
      expect(component.activeType()).toBe('DOMAIN_CARD');
    });

    it('does NOT promote when universal filter (tier) applied in mixed search', () => {
      component.query.set('flame');
      component.onFiltersChanged({ tier: 2 });
      expect(component.activeType()).toBeNull();
      expect(component.viewMode()).toBe('mixedSearch');
    });

    it('does NOT promote when universal filter (expansionId) applied in mixed search', () => {
      component.query.set('flame');
      component.onFiltersChanged({ expansionId: 1 });
      expect(component.activeType()).toBeNull();
    });

    it('does NOT promote when already in focusedSearch', () => {
      component.query.set('flame');
      component.activeType.set('ARMOR');
      component.onFiltersChanged({ adversaryType: 'BOSS' });
      expect(component.activeType()).toBe('ARMOR');
    });
  });

  describe('filter preservation across search/browse transitions', () => {
    it('preserves filters when clearing query while type focused (focusedSearch → focusedBrowse)', () => {
      component.query.set('flame');
      component.activeType.set('WEAPON');
      component.filters.set({ tier: 2 });
      fixture.detectChanges();
      expect(component.viewMode()).toBe('focusedSearch');

      component.query.set('');
      fixture.detectChanges();
      expect(component.viewMode()).toBe('focusedBrowse');
      expect(component.filters()).toEqual({ tier: 2 });
      expect(browseSpy.browse).toHaveBeenCalledWith('WEAPON', { tier: 2 }, 0);
    });

    it('preserves filters when adding query while type focused (focusedBrowse → focusedSearch)', () => {
      component.activeType.set('WEAPON');
      component.filters.set({ tier: 1 });
      fixture.detectChanges();
      expect(component.viewMode()).toBe('focusedBrowse');

      component.query.set('sword');
      fixture.detectChanges();
      expect(component.viewMode()).toBe('focusedSearch');
      expect(component.filters()).toEqual({ tier: 1 });
    });
  });

  describe('onQueryChanged', () => {
    it('resets currentPage to 0', () => {
      component.currentPage.set(3);
      component.onQueryChanged('new query');
      expect(component.currentPage()).toBe(0);
    });
  });

  describe('onTypeSelected', () => {
    it('resets currentPage to 0', () => {
      component.currentPage.set(2);
      component.onTypeSelected('ARMOR');
      expect(component.currentPage()).toBe(0);
    });
  });

  describe('onFiltersChanged', () => {
    it('resets currentPage to 0', () => {
      component.currentPage.set(5);
      component.onFiltersChanged({ tier: 1 });
      expect(component.currentPage()).toBe(0);
    });
  });

  describe('isShortQuery computed', () => {
    it('is false when query is empty', () => {
      component.query.set('');
      expect(component.isShortQuery()).toBe(false);
    });

    it('is true when query is 1 character', () => {
      component.query.set('a');
      expect(component.isShortQuery()).toBe(true);
    });

    it('is true when query is 2 characters', () => {
      component.query.set('ab');
      expect(component.isShortQuery()).toBe(true);
    });

    it('is false when query is exactly 3 characters', () => {
      component.query.set('abc');
      expect(component.isShortQuery()).toBe(false);
    });

    it('is false when query is longer than 3 characters', () => {
      component.query.set('sword');
      expect(component.isShortQuery()).toBe(false);
    });

    it('is false when query is whitespace only', () => {
      component.query.set('  ');
      expect(component.isShortQuery()).toBe(false);
    });
  });

  describe('hasActiveFilters computed', () => {
    it('is false when filters are empty', () => {
      component.filters.set({});
      expect(component.hasActiveFilters()).toBe(false);
    });

    it('is true when at least one filter is set', () => {
      component.filters.set({ tier: 2 });
      expect(component.hasActiveFilters()).toBe(true);
    });
  });

  describe('onClearFilters', () => {
    it('resets filters signal to empty object', () => {
      component.filters.set({ tier: 2, isOfficial: true });
      component.query.set('flame');
      component.onClearFilters();
      expect(component.filters()).toEqual({});
    });

    it('preserves the query when clearing filters', () => {
      component.filters.set({ tier: 2 });
      component.query.set('flame');
      component.onClearFilters();
      expect(component.query()).toBe('flame');
    });

    it('resets currentPage to 0', () => {
      component.currentPage.set(3);
      component.onClearFilters();
      expect(component.currentPage()).toBe(0);
    });

    it('syncs URL after clearing filters', () => {
      component.filters.set({ tier: 2 });
      component.onClearFilters();
      expect(router.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: expect.objectContaining({ filters: null }) })
      );
    });
  });

  describe('state — Keep typing hint', () => {
    it('shows hint element when query is 1 char', () => {
      component.query.set('a');
      fixture.detectChanges();
      const hint = fixture.nativeElement.querySelector('.reference-hint');
      expect(hint).toBeTruthy();
    });

    it('shows hint element when query is 2 chars', () => {
      component.query.set('ab');
      fixture.detectChanges();
      const hint = fixture.nativeElement.querySelector('.reference-hint');
      expect(hint).toBeTruthy();
    });

    it('does not show hint when query is empty', () => {
      component.query.set('');
      fixture.detectChanges();
      const hint = fixture.nativeElement.querySelector('.reference-hint');
      expect(hint).toBeNull();
    });

    it('does not show hint when query is 3+ chars', () => {
      component.query.set('abc');
      fixture.detectChanges();
      const hint = fixture.nativeElement.querySelector('.reference-hint');
      expect(hint).toBeNull();
    });
  });

  describe('state — loading skeleton (mixedSearch)', () => {
    it('renders codex-skeleton when loading in mixedSearch mode', () => {
      component.query.set('sword');
      component.loading.set(true);
      fixture.detectChanges();
      const skeleton = fixture.nativeElement.querySelector('app-codex-skeleton');
      expect(skeleton).toBeTruthy();
    });
  });

  describe('state — loading skeleton (focusedBrowse)', () => {
    it('renders codex-skeleton when loading in focusedBrowse mode', () => {
      const pending$ = new Subject<typeof MOCK_BROWSE_RESULT>();
      browseSpy.browse.mockReturnValue(pending$.asObservable());
      component.activeType.set('WEAPON');
      fixture.detectChanges();
      const skeleton = fixture.nativeElement.querySelector('app-codex-skeleton');
      expect(skeleton).toBeTruthy();
    });
  });

  describe('state — error (mixedSearch)', () => {
    it('renders error surface when error is true in mixedSearch mode', () => {
      component.query.set('sword');
      component.error.set(true);
      fixture.detectChanges();
      const errorSurface = fixture.nativeElement.querySelector('.codex-error-surface');
      expect(errorSurface).toBeTruthy();
    });
  });

  describe('state — error (focusedBrowse)', () => {
    it('renders error surface when error is true in focusedBrowse mode', () => {
      browseSpy.browse.mockReturnValue(throwError(() => new Error('fail')));
      component.activeType.set('WEAPON');
      fixture.detectChanges();
      const errorSurface = fixture.nativeElement.querySelector('.codex-error-surface');
      expect(errorSurface).toBeTruthy();
    });
  });

  describe('customize action (focused views)', () => {
    it('offers the customize action on focused weapon results', () => {
      vi.spyOn(TestBed.inject(AuthService), 'isLoggedIn').mockReturnValue(true);
      component.query.set('sword');
      component.activeType.set('WEAPON');
      component.results.set([
        { type: 'WEAPON', id: 4, name: 'Longsword', relevanceScore: 8, card: { id: 4, name: 'Longsword', description: '', cardType: 'class' } },
      ]);
      component.loading.set(false);
      fixture.detectChanges();

      const actions = fixture.nativeElement.querySelectorAll('app-customize-item-action button');
      expect(actions.length).toBe(1);
    });

    it('offers no customize action on focused adversary results', () => {
      vi.spyOn(TestBed.inject(AuthService), 'isLoggedIn').mockReturnValue(true);
      component.query.set('goblin');
      component.activeType.set('ADVERSARY');
      component.results.set([
        { type: 'ADVERSARY', id: 4, name: 'Goblin', relevanceScore: 8, adversary: { id: 4, name: 'Goblin', tier: 1, adversaryType: 'STANDARD' } },
      ]);
      component.loading.set(false);
      fixture.detectChanges();

      const actions = fixture.nativeElement.querySelectorAll('app-customize-item-action button');
      expect(actions.length).toBe(0);
    });
  });

  describe('state — empty search results', () => {
    it('renders codex-empty-state when mixedSections is empty and not loading', () => {
      component.query.set('xyzzy');
      component.results.set([]);
      component.loading.set(false);
      fixture.detectChanges();
      const empty = fixture.nativeElement.querySelector('app-codex-empty-state');
      expect(empty).toBeTruthy();
    });
  });

  describe('mixedSections — feature exclusion', () => {
    it('excludes FEATURE results from mixedSections', () => {
      component.results.set([
        { type: 'FEATURE', id: 1, name: 'Blade Dance', relevanceScore: 10, card: { id: 1, name: 'Blade Dance', description: '', cardType: 'class' } },
        { type: 'WEAPON', id: 2, name: 'Longsword', relevanceScore: 8, card: { id: 2, name: 'Longsword', description: '', cardType: 'class' } },
      ]);
      const sections = component.mixedSections();
      expect(sections.every(s => s.type !== 'FEATURE')).toBe(true);
      expect(sections.length).toBe(1);
      expect(sections[0].type).toBe('WEAPON');
    });

    it('produces no sections when all results are FEATURE type', () => {
      component.results.set([
        { type: 'FEATURE', id: 1, name: 'Power Strike', relevanceScore: 9, card: { id: 1, name: 'Power Strike', description: '', cardType: 'class' } },
      ]);
      expect(component.mixedSections()).toEqual([]);
    });
  });

  describe('re-search on type/filter change (no distinctUntilChanged)', () => {
    it('re-runs search with type filter when user clicks a type facet after searching', () => {
      vi.useFakeTimers();
      component.query.set('dragon');
      fixture.detectChanges();
      vi.advanceTimersByTime(250);
      expect(searchSpy.search).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'dragon' }),
      );
      searchSpy.search.mockClear();

      component.onTypeSelected('SUBCLASS_CARD');
      fixture.detectChanges();
      vi.advanceTimersByTime(250);

      expect(searchSpy.search).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'dragon', types: ['SUBCLASS_CARD'] }),
      );
    });

    it('re-runs search when a filter changes in focusedSearch (query unchanged)', () => {
      vi.useFakeTimers();
      component.query.set('dragon');
      component.activeType.set('ADVERSARY');
      fixture.detectChanges();
      vi.advanceTimersByTime(250);
      searchSpy.search.mockClear();

      component.onFiltersChanged({ adversaryType: 'BOSS' });
      fixture.detectChanges();
      vi.advanceTimersByTime(250);

      expect(searchSpy.search).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'dragon', adversaryType: 'BOSS' }),
      );
    });

    it('re-runs search when page changes (query unchanged)', () => {
      vi.useFakeTimers();
      component.query.set('dragon');
      fixture.detectChanges();
      vi.advanceTimersByTime(250);
      searchSpy.search.mockClear();

      component.onPageChanged(2);
      fixture.detectChanges();
      vi.advanceTimersByTime(250);

      expect(searchSpy.search).toHaveBeenCalledWith(
        expect.objectContaining({ q: 'dragon', page: 2 }),
      );
    });
  });

  describe('domain options loading', () => {
    it('calls DomainService.getDomainsPaginated on init', () => {
      expect(domainSpy.getDomainsPaginated).toHaveBeenCalledWith({ page: 0, size: 100 });
    });

    it('populates domainOptions signal with loaded domains', () => {
      expect(component.domainOptions()).toEqual([
        { value: '11', label: 'Arcana' },
        { value: '12', label: 'Blade' },
        { value: '13', label: 'Midnight' },
      ]);
    });

    it('leaves domainOptions empty when the domain request fails', () => {
      domainSpy.getDomainsPaginated.mockReturnValue(throwError(() => new Error('boom')));
      const f = TestBed.createComponent(Reference);
      f.detectChanges();
      expect(f.componentInstance.domainOptions()).toEqual([]);
    });
  });

  describe('class options loading', () => {
    it('populates classOptions signal with loaded classes on init', () => {
      expect(component.classOptions()).toEqual([
        { value: '1', label: 'Warrior' },
        { value: '2', label: 'Bard' },
      ]);
    });
  });

  describe('filter auto-promotion — SUBCLASS_CARD', () => {
    it('promotes to SUBCLASS_CARD when associatedClassId filter applied in mixed search', () => {
      component.query.set('warden');
      component.onFiltersChanged({ associatedClassId: 1 });
      expect(component.activeType()).toBe('SUBCLASS_CARD');
    });
  });

  describe('state — rail dimming', () => {
    it('adds loading class to reference-rail when loading in mixedSearch', () => {
      component.query.set('sword');
      component.loading.set(true);
      fixture.detectChanges();
      const rail = fixture.nativeElement.querySelector('.reference-rail');
      expect(rail?.classList.contains('loading')).toBe(true);
    });

    it('removes loading class from reference-rail when not loading', () => {
      component.query.set('sword');
      component.loading.set(false);
      fixture.detectChanges();
      const rail = fixture.nativeElement.querySelector('.reference-rail');
      expect(rail?.classList.contains('loading')).toBe(false);
    });
  });
});

describe('Reference — URL hydration with pre-set query params', () => {
  function buildHydrationTestBed(queryParams: Record<string, string>) {
    const searchSpy = { search: vi.fn().mockReturnValue(of(MOCK_SEARCH_RESPONSE)) };
    const browseSpy = { browse: vi.fn().mockReturnValue(of(MOCK_BROWSE_RESULT)) };
    const domainSpy = { getDomainsPaginated: vi.fn().mockReturnValue(of(MOCK_DOMAIN_LIST)) };
    const expansionSpy = { getExpansions: vi.fn().mockReturnValue(of([])) };
    const classSpy = { getClassOptions: vi.fn().mockReturnValue(of([])) };

    TestBed.configureTestingModule({
      imports: [Reference],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SearchService, useValue: searchSpy },
        { provide: CodexBrowseService, useValue: browseSpy },
        { provide: DomainService, useValue: domainSpy },
        { provide: ExpansionService, useValue: expansionSpy },
        { provide: ClassService, useValue: classSpy },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParams } } },
      ],
    });

    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(Reference);
    f.detectChanges();
    return f.componentInstance;
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads query from route snapshot on init', () => {
    const c = buildHydrationTestBed({ q: 'sword' });
    expect(c.query()).toBe('sword');
  });

  it('reads type from route snapshot on init', () => {
    const c = buildHydrationTestBed({ type: 'WEAPON' });
    expect(c.activeType()).toBe('WEAPON');
  });

  it('reads page from route snapshot on init', () => {
    const c = buildHydrationTestBed({ page: '3' });
    expect(c.currentPage()).toBe(3);
  });

  it('parses JSON filters from route snapshot', () => {
    const c = buildHydrationTestBed({ filters: JSON.stringify({ tier: 3 }) });
    expect(c.filters()).toEqual({ tier: 3 });
  });

  it('ignores malformed filters param gracefully (falls back to default)', () => {
    const c = buildHydrationTestBed({ filters: 'not-valid-json' });
    expect(c.filters()).toEqual({ isOfficial: true });
  });
});

describe('Reference — refine sheet integration', () => {
  let fixture: ComponentFixture<Reference>;
  let component: Reference;

  beforeEach(async () => {
    const searchSpy = { search: vi.fn().mockReturnValue(of(MOCK_SEARCH_RESPONSE)) };
    const browseSpy = { browse: vi.fn().mockReturnValue(of(MOCK_BROWSE_RESULT)) };
    const domainSpy = { getDomainsPaginated: vi.fn().mockReturnValue(of(MOCK_DOMAIN_LIST)) };
    const expansionSpy = { getExpansions: vi.fn().mockReturnValue(of([])) };
    const classSpy = { getClassOptions: vi.fn().mockReturnValue(of([])) };
    const routeStub = { snapshot: { queryParams: {} } };

    TestBed.configureTestingModule({
      imports: [Reference],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SearchService, useValue: searchSpy },
        { provide: CodexBrowseService, useValue: browseSpy },
        { provide: DomainService, useValue: domainSpy },
        { provide: ExpansionService, useValue: expansionSpy },
        { provide: ClassService, useValue: classSpy },
        { provide: ActivatedRoute, useValue: routeStub },
      ],
    });

    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(Reference);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.style.overflow = '';
  });

  it('refineSheetOpen starts as false', () => {
    expect(component.refineSheetOpen()).toBe(false);
  });

  it('onRefineOpen sets refineSheetOpen to true', () => {
    component.onRefineOpen();
    expect(component.refineSheetOpen()).toBe(true);
  });

  it('onRefineClose sets refineSheetOpen to false', () => {
    component.onRefineOpen();
    component.onRefineClose();
    expect(component.refineSheetOpen()).toBe(false);
  });

  it('does not render app-refine-sheet when refineSheetOpen is false', () => {
    component.refineSheetOpen.set(false);
    fixture.detectChanges();
    const sheet = fixture.nativeElement.querySelector('app-refine-sheet');
    expect(sheet).toBeNull();
  });

  it('renders app-refine-sheet when refineSheetOpen is true', () => {
    component.refineSheetOpen.set(true);
    fixture.detectChanges();
    const sheet = fixture.nativeElement.querySelector('app-refine-sheet');
    expect(sheet).toBeTruthy();
  });

  it('filter changes from refine sheet update the reference filters signal', () => {
    component.refineSheetOpen.set(true);
    fixture.detectChanges();
    component.onFiltersChanged({ tier: 3 });
    expect(component.filters()).toEqual({ tier: 3 });
  });

  it('renders refine-toggle-btn in non-landing view modes (CSS hides it on desktop)', () => {
    component.query.set('sword');
    fixture.detectChanges();
    const btn = fixture.nativeElement.querySelector('.refine-toggle-btn');
    expect(btn).toBeTruthy();
  });

  it('clicking refine-toggle-btn opens the refine sheet', () => {
    component.query.set('sword');
    fixture.detectChanges();
    const btn = fixture.nativeElement.querySelector('.refine-toggle-btn');
    btn?.click();
    fixture.detectChanges();
    expect(component.refineSheetOpen()).toBe(true);
  });
});

describe('Reference — signed out', () => {
  type Spies = ReturnType<typeof buildTestBed>;
  const unauthorized = () => throwError(() => new HttpErrorResponse({ status: 401 }));

  function open(queryParams: Record<string, string>, prepare?: (spies: Spies) => void) {
    const spies = buildTestBed(queryParams);
    const authService = TestBed.inject(AuthService);
    prepare?.(spies);
    const fixture = TestBed.createComponent(Reference);
    const element = fixture.nativeElement as HTMLElement;
    const showsPrompt = () => element.querySelector('app-sign-in-prompt') !== null;
    return { ...spies, authService, fixture, element, showsPrompt };
  }

  function expectNoRequests({ searchSpy, browseSpy, domainSpy, expansionSpy, classSpy }: Spies): void {
    for (const spy of [searchSpy.search, browseSpy.browse, domainSpy.getDomainsPaginated, expansionSpy.getExpansions, classSpy.getClassOptions]) {
      expect(spy).not.toHaveBeenCalled();
    }
  }

  afterEach(() => vi.useRealTimers());

  it.each<Record<string, string>>([{}, { type: 'WEAPON' }, { q: 'sword', filters: '{"tier":2}' }])(
    'shows only the prompt, and asks the server nothing, for %j',
    params => {
      vi.useFakeTimers();
      const page = open(params, () => TestBed.inject(AuthService).clearUser());
      page.fixture.detectChanges();
      vi.advanceTimersByTime(500);

      expect(page.showsPrompt()).toBe(true);
      expect(page.element.querySelector('app-codex-search-bar')).toBeNull();
      expect(page.element.querySelector('[role="alert"]')).toBeNull();
      expectNoRequests(page);
    },
  );

  it('shows the prompt when the session has ended while browsing', async () => {
    const page = open({ type: 'WEAPON' }, ({ browseSpy }) => browseSpy.browse.mockImplementation(unauthorized));
    document.body.append(page.element);
    page.fixture.detectChanges();
    await page.fixture.whenStable();

    expect(page.showsPrompt()).toBe(true);
    expect(page.fixture.componentInstance.error()).toBe(false);
    expect(page.fixture.componentInstance.loading()).toBe(false);
    expect(document.activeElement).toBe(page.element.querySelector('h1'));
    page.element.remove();
  });

  it('shows the prompt when the session has ended while searching', () => {
    vi.useFakeTimers();
    const page = open({ q: 'sword' }, ({ searchSpy }) => searchSpy.search.mockImplementation(unauthorized));
    page.fixture.detectChanges();
    vi.advanceTimersByTime(250);
    page.fixture.detectChanges();
    expect(page.showsPrompt()).toBe(true);
  });

  it.each([500, 0, 403])('keeps the error for status %i', status => {
    const page = open({ type: 'WEAPON' }, ({ browseSpy }) =>
      browseSpy.browse.mockReturnValue(throwError(() => new HttpErrorResponse({ status }))));
    page.fixture.detectChanges();
    expect(page.showsPrompt()).toBe(false);
    expect(page.element.querySelector('.codex-error-surface')).toBeTruthy();
  });

  it('drops a search that was still waiting when the session ended', () => {
    vi.useFakeTimers();
    const page = open({ q: 'sword' });
    page.fixture.detectChanges();
    page.authService.clearUser();
    page.fixture.detectChanges();
    vi.advanceTimersByTime(500);
    expect(page.searchSpy.search).not.toHaveBeenCalled();
  });
});
