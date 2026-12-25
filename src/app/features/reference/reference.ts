import { Component, ChangeDetectionStrategy, signal, computed, effect, inject, untracked, viewChild, DestroyRef, Injector, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, ActivatedRoute } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { SearchService } from '../../shared/services/search.service';
import { DomainService } from '../../shared/services/domain.service';
import { ExpansionService } from '../../shared/services/expansion.service';
import { ClassService } from '../../shared/services/class.service';
import { CodexBrowseService, BrowsableType, isBrowsableType } from '../../shared/services/codex-browse.service';
import { BrowseResult, SearchFilters, SearchableEntityType, typeLabels } from '../../shared/models/search.model';
import { MappedSearchResult, mapSearchResult } from '../../shared/mappers/search-result.mapper';
import { CodexSearchBar } from './components/codex-search-bar/codex-search-bar';
import { TypeFacetTabs } from './components/type-facet-tabs/type-facet-tabs';
import { FilterRail, FilterOption } from './components/filter-rail/filter-rail';
import { RefineSheet } from './components/refine-sheet/refine-sheet';
import { LandingTypeGrid } from './components/landing-type-grid/landing-type-grid';
import { ResultSection } from './components/result-section/result-section';
import { PaginationControls } from '../../shared/components/pagination-controls/pagination-controls';
import { CodexSkeleton } from './components/codex-skeleton/codex-skeleton';
import { CodexEmptyState } from './components/codex-empty-state/codex-empty-state';
import { ResultCard } from './components/result-card/result-card';
import { SubclassPathSelector } from '../../shared/components/subclass-path-selector/subclass-path-selector';
import { SignInPrompt } from '../../shared/components/sign-in-prompt/sign-in-prompt';
import { CardData } from '../../shared/components/daggerheart-card/daggerheart-card.model';
import { focusAfterRender } from '../../shared/utils/focus.utils';
import { PreferencesService } from '../../core/services/preferences.service';
import { AuthService } from '../../core/services/auth.service';

export type ViewMode = 'landing' | 'mixedSearch' | 'focusedSearch' | 'focusedBrowse';

export interface MixedSection {
  type: SearchableEntityType;
  results: MappedSearchResult[];
  totalCount: number;
  topScore: number;
}

const TYPE_FROM_FILTER: Partial<Record<keyof SearchFilters, SearchableEntityType>> = {
  adversaryType: 'ADVERSARY', trait: 'WEAPON', range: 'WEAPON', burden: 'WEAPON',
  isConsumable: 'LOOT', domainCardType: 'DOMAIN_CARD', associatedDomainId: 'DOMAIN_CARD',
  level: 'DOMAIN_CARD', associatedClassId: 'SUBCLASS_CARD', environmentType: 'ENVIRONMENT',
};

const MIXED_VIEW_CAP = 5;

@Component({
  selector: 'app-reference',
  templateUrl: './reference.html',
  styleUrl: './reference.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CodexSearchBar, TypeFacetTabs, FilterRail, RefineSheet, LandingTypeGrid, ResultSection, PaginationControls, CodexSkeleton, CodexEmptyState, ResultCard, SubclassPathSelector, SignInPrompt],
})
export class Reference implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly searchService = inject(SearchService);
  private readonly browseService = inject(CodexBrowseService);
  private readonly domainService = inject(DomainService);
  private readonly expansionService = inject(ExpansionService);
  private readonly classService = inject(ClassService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly preferencesService = inject(PreferencesService);
  private readonly authService = inject(AuthService);
  private readonly injector = inject(Injector);

  /** The server gives card data only to users, so nothing is asked of it before. */
  readonly isSignedOut = this.authService.isSignedOut;
  private readonly signInPrompt = viewChild(SignInPrompt);

  readonly sheetLayout = this.preferencesService.sheetLayout;

  readonly query = signal('');
  readonly activeType = signal<SearchableEntityType | null>(null);
  readonly filters = signal<SearchFilters>({ isOfficial: true });
  readonly refineSheetOpen = signal(false);
  readonly currentPage = signal(0);
  readonly results = signal<MappedSearchResult[]>([]);
  readonly browseResult = signal<BrowseResult | null>(null);
  readonly totalPages = signal(0);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly domainOptions = signal<FilterOption[]>([]);
  readonly classOptions = signal<FilterOption[]>([]);
  readonly expansionOptions = signal<FilterOption[]>([]);

  readonly viewMode = computed<ViewMode>(() => {
    const q = this.query().trim();
    const t = this.activeType();
    if (!q && !t) return 'landing';
    if (!q) return 'focusedBrowse';
    return t ? 'focusedSearch' : 'mixedSearch';
  });

  readonly mixedSections = computed<MixedSection[]>(() => {
    const results = this.results();
    const grouped = new Map<SearchableEntityType, MappedSearchResult[]>();
    for (const r of results) {
      // FEATURE results are silently dropped in mixed search — features have no
      // standalone card design and are not a browsable type in the UI.
      if (r.type === 'FEATURE') continue;
      const existing = grouped.get(r.type) ?? [];
      grouped.set(r.type, [...existing, r]);
    }
    const sections: MixedSection[] = [];
    for (const [type, items] of grouped.entries()) {
      const topScore = Math.max(...items.map(i => i.relevanceScore ?? 0));
      sections.push({ type, results: items.slice(0, MIXED_VIEW_CAP), totalCount: items.length, topScore });
    }
    return sections.sort((a, b) => b.topScore - a.topScore);
  });

  readonly focusedResults = computed<MappedSearchResult[]>(() => {
    const mode = this.viewMode();
    if (mode === 'focusedSearch') return this.results();
    if (mode === 'focusedBrowse') {
      const br = this.browseResult();
      if (!br) return [];
      return [
        ...br.cards.map(card => ({ type: this.activeType()!, id: card.id, name: card.name, relevanceScore: null, card })),
        ...br.adversaries.map(adv => ({ type: this.activeType()!, id: adv.id, name: adv.name, relevanceScore: null, adversary: adv })),
      ];
    }
    return [];
  });

  readonly focusedTotalPages = computed<number>(() => {
    const mode = this.viewMode();
    if (mode === 'focusedBrowse') return this.browseResult()?.totalPages ?? 0;
    return this.totalPages();
  });

  readonly isShortQuery = computed<boolean>(() => {
    const q = this.query().trim();
    return q.length > 0 && q.length < 3;
  });

  readonly hasActiveFilters = computed<boolean>(() => Object.keys(this.filters()).length > 0);

  readonly isSubclassView = computed<boolean>(() => this.activeType() === 'SUBCLASS_CARD');

  readonly subclassCards = computed<CardData[]>(() => {
    if (!this.isSubclassView()) return [];
    return this.focusedResults()
      .filter(r => r.card)
      .map(r => r.card!);
  });

  readonly searchPlaceholder = computed<string>(() => {
    const type = this.activeType();
    if (type) {
      const label = this.typeLabelFor(type).toLowerCase();
      return `Search within ${label}…`;
    }
    return 'Search the archives…';
  });

  private readonly searchInput$ = new Subject<string>();

  constructor() {
    this.searchInput$
      .pipe(debounceTime(250), takeUntilDestroyed(this.destroyRef))
      .subscribe(q => this.runSearch(q));
    effect(() => {
      if (this.isSignedOut()) return;
      untracked(() => this.loadOptions());
    });
    effect(() => {
      if (this.isSignedOut()) return;
      const mode = this.viewMode();
      const q = this.query().trim();
      const type = this.activeType();
      const filters = this.filters();
      const page = this.currentPage();
      if (mode === 'landing') { this.results.set([]); this.browseResult.set(null); return; }
      if (mode === 'focusedBrowse') {
        // FEATURE is deliberately absent from BROWSABLE_TYPES (no clickable category, no
        // "View all" section -- see BROWSABLE_TYPES' doc comment), but it does have a working
        // CodexBrowseService arm, so it remains reachable via a hand-crafted `?type=FEATURE`
        // URL. The backend restricts the standalone feature endpoints to MODERATOR+ (a
        // Feature's own srd/isOfficial flags can go stale relative to the parent that granted
        // them, so the endpoint can't be trusted to reflect a parent's current gating -- see
        // FeatureController's javadoc). Below that role, treat it the same as "no active type"
        // rather than firing a request that would 403 and surface as an error.
        if (type === 'FEATURE' && !this.authService.isModerator()) {
          this.browseResult.set(null);
          this.loading.set(false);
          this.error.set(false);
          return;
        }
        // `type` is guaranteed non-null here (focusedBrowse only occurs when activeType is set,
        // per the viewMode computed above), but it may still be a SearchableEntityType with no
        // browse endpoint -- e.g. reached via a hand-crafted `?type=QUESTION` URL rather than a
        // "View all" click, since the template only offers "View all" for genuinely browsable
        // types (see reference.html). Guard rather than cast: an unchecked `as BrowsableType`
        // here previously let an unsupported type reach CodexBrowseService.browse(), whose
        // switch has no case for it, returning undefined and crashing on `.pipe()`.
        if (type && isBrowsableType(type)) {
          this.executeBrowse(type, filters, page);
        } else {
          this.browseResult.set(null);
          this.loading.set(false);
          this.error.set(true);
        }
        return;
      }
      this.searchInput$.next(q);
    });
  }

  ngOnInit(): void {
    const p = this.route.snapshot.queryParams;
    if (p['q']) this.query.set(p['q'] as string);
    if (p['type']) this.activeType.set(p['type'] as SearchableEntityType);
    if (p['page']) this.currentPage.set(Number(p['page']));
    if (p['filters']) { try { this.filters.set(JSON.parse(p['filters'] as string) as SearchFilters); } catch { /* ignore */ } }
  }

  private loadOptions(): void {
    this.loadDomainOptions();
    this.loadClassOptions();
    this.loadExpansionOptions();
  }

  private loadClassOptions(): void {
    this.classService.getClassOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: list => this.classOptions.set(
          list.map(c => ({ value: String(c.id), label: c.label })),
        ),
        error: (err: unknown) => this.noticeSignedOut(err), // otherwise silent — filter select simply won't appear
      });
  }

  private loadExpansionOptions(): void {
    this.expansionService.getExpansions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: list => this.expansionOptions.set(
          list.map(e => ({ value: String(e.id), label: e.name })),
        ),
        error: (err: unknown) => this.noticeSignedOut(err), // otherwise silent — filter select simply won't appear
      });
  }

  private loadDomainOptions(): void {
    this.domainService.getDomainsPaginated({ page: 0, size: 100 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => this.domainOptions.set(
          res.cards.map(c => ({ value: String(c.id), label: c.name })),
        ),
        error: (err: unknown) => this.noticeSignedOut(err), // otherwise silent — filter select simply won't appear
      });
  }

  onQueryChanged(q: string): void {
    this.currentPage.set(0);
    this.query.set(q);
    this.syncUrl();
  }

  onTypeSelected(type: SearchableEntityType | null): void {
    this.currentPage.set(0);
    this.activeType.set(type);
    this.syncUrl();
  }

  onRefineOpen(): void {
    this.refineSheetOpen.set(true);
  }

  onRefineClose(): void {
    this.refineSheetOpen.set(false);
  }

  onFiltersChanged(newFilters: SearchFilters): void {
    if (this.viewMode() === 'mixedSearch') {
      const promoted = (Object.keys(newFilters) as (keyof SearchFilters)[])
        .map(k => TYPE_FROM_FILTER[k]).find(Boolean);
      if (promoted) this.activeType.set(promoted);
    }
    this.currentPage.set(0);
    this.filters.set(newFilters);
    this.syncUrl();
  }

  onPageChanged(page: number): void { this.currentPage.set(page); this.syncUrl(); }

  onClearFilters(): void {
    this.filters.set({});
    this.currentPage.set(0);
    this.syncUrl();
  }

  onViewAll(type: SearchableEntityType): void {
    this.activeType.set(type);
    this.currentPage.set(0);
    this.syncUrl();
  }

  onAllTypes(): void {
    this.activeType.set(null);
    this.currentPage.set(0);
    this.syncUrl();
  }

  /**
   * Whether a mixed-search section's type can actually be browsed via "View all". Five
   * `SearchableEntityType`s (`SUBCLASS_PATH`, `EXPANSION`, `ENCOUNTER`,
   * `QUESTION`, `CARD_COST_TAG`) are indexed and searchable but have no per-type browse
   * endpoint wired into `CodexBrowseService`, so "View all" must not be offered for them.
   */
  isSectionBrowsable(type: SearchableEntityType): boolean {
    return isBrowsableType(type);
  }

  typeLabelFor(type: SearchableEntityType): string {
    return typeLabels[type] ?? type;
  }

  private runSearch(q: string): void {
    if (q.length < 3 || this.isSignedOut()) return;
    this.loading.set(true);
    this.error.set(false);
    const type = this.activeType();
    this.searchService
      .search({ q, types: type ? [type] : undefined, ...this.filters(), page: this.currentPage() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.results.set(res.results.map(mapSearchResult));
          this.totalPages.set(res.totalPages);
          this.loading.set(false);
        },
        error: (err: unknown) => this.onLoadFailed(err),
      });
  }

  private executeBrowse(type: BrowsableType, filters: SearchFilters, page: number): void {
    this.loading.set(true);
    this.error.set(false);
    this.browseService.browse(type, filters as Record<string, unknown>, page)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => { this.browseResult.set(res); this.loading.set(false); },
        error: (err: unknown) => this.onLoadFailed(err),
      });
  }

  private onLoadFailed(err: unknown): void {
    this.loading.set(false);
    if (!this.noticeSignedOut(err)) this.error.set(true);
  }

  /** The session can end while the page is open. The page then makes way for the sign-in prompt. */
  private noticeSignedOut(err: unknown): boolean {
    if (!(err instanceof HttpErrorResponse) || err.status !== 401) return false;
    this.authService.clearUser();
    focusAfterRender(() => this.signInPrompt()?.headingElement(), this.injector);
    return true;
  }

  private syncUrl(): void {
    const filtersStr = Object.keys(this.filters()).length ? JSON.stringify(this.filters()) : null;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: this.query() || null, type: this.activeType() ?? null,
        page: this.currentPage() > 0 ? this.currentPage() : null, filters: filtersStr,
      },
      queryParamsHandling: 'merge',
    });
  }
}
