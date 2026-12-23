import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, forkJoin, map, of, shareReplay, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import { PaginatedResponse } from '../models/api.model';
import { AdversaryApiResponse, AdversaryFilters } from '../models/adversary-api.model';
import { AdversaryData } from '../components/adversary-card/adversary-card.model';
import { mapAdversaryToAdversaryData } from '../mappers/adversary.mapper';

export interface PaginatedAdversaries {
  adversaries: AdversaryData[];
  currentPage: number;
  totalPages: number;
  totalElements: number;
}

/** The most the server gives in one answer. */
const MAX_PAGE_SIZE = 100;

@Injectable({ providedIn: 'root' })
export class AdversaryService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly baseUrl = `${environment.apiUrl}/dh/adversaries`;

  private cache: { userId: number | undefined; adversaries$: Observable<AdversaryData[]> } | null = null;

  /**
   * Every adversary the signed-in user may use, with full stat blocks. Loaded once and then shared,
   * until `clearCache` or until someone else signs in: the list holds the user's private homebrew.
   * After a failure the next call loads it again.
   */
  getAllAdversaries(): Observable<AdversaryData[]> {
    const userId = this.authService.user()?.id;
    if (!this.cache || this.cache.userId !== userId) {
      this.cache = { userId, adversaries$: this.loadAllPages().pipe(shareReplay(1)) };
    }
    return this.cache.adversaries$;
  }

  /** Call after anything that changes an adversary or the features on it. */
  clearCache(): void {
    this.cache = null;
  }

  getAdversaries(filters: AdversaryFilters = {}): Observable<PaginatedAdversaries> {
    let params = new HttpParams()
      .set('expand', 'features,experiences')
      .set('size', filters.size ?? 20);

    if (filters.tier !== undefined) {
      const tiers = Array.isArray(filters.tier) ? filters.tier : [filters.tier];
      for (const tier of tiers) {
        params = params.append('tier', tier);
      }
    }
    if (filters.name !== undefined) {
      params = params.set('name', filters.name);
    }
    if (filters.adversaryType !== undefined) {
      params = params.set('adversaryType', filters.adversaryType);
    }
    if (filters.isOfficial !== undefined) {
      params = params.set('isOfficial', filters.isOfficial);
    }
    if (filters.expansionId !== undefined) {
      params = params.set('expansionId', filters.expansionId);
    }
    if (filters.page !== undefined) {
      params = params.set('page', filters.page);
    }

    return this.http
      .get<PaginatedResponse<AdversaryApiResponse>>(this.baseUrl, { params, withCredentials: true })
      .pipe(map(response => ({
        adversaries: response.content.map(mapAdversaryToAdversaryData),
        currentPage: response.currentPage,
        totalPages: response.totalPages,
        totalElements: response.totalElements,
      })));
  }

  private loadAllPages(): Observable<AdversaryData[]> {
    const loadPage = (page: number) => this.getAdversaries({ page, size: MAX_PAGE_SIZE });
    return loadPage(0).pipe(
      switchMap(first => {
        const otherPages = Array.from({ length: first.totalPages - 1 }, (_, index) => loadPage(index + 1));
        return forkJoin([of(first), ...otherPages]);
      }),
      map(pages => pages.flatMap(page => page.adversaries)),
    );
  }
}
