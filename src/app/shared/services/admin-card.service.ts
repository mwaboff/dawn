import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, finalize } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdversaryService } from './adversary.service';

@Injectable({ providedIn: 'root' })
export class AdminCardService {
  private readonly http = inject(HttpClient);
  private readonly adversaryService = inject(AdversaryService);

  private readonly ENDPOINT_MAP: Record<string, string> = {
    'class': '/dh/classes',
    'subclass': '/dh/cards/subclass',
    'ancestry': '/dh/cards/ancestry',
    'community': '/dh/cards/community',
    'domain': '/dh/domains',
    'domainCard': '/dh/cards/domain',
    'weapon': '/dh/weapons',
    'armor': '/dh/armors',
    'loot': '/dh/loot',
    'subclassPath': '/dh/subclass-paths',
    'adversary': '/dh/adversaries',
    'feature': '/dh/features',
    'question': '/dh/questions',
    transformationCard: '/dh/transformation-cards',
    environment: '/dh/environments',
    martialStance: '/dh/martial-stances',
    beastform: '/dh/beastforms',
    condition: '/dh/conditions',
    expansion: '/dh/expansions',
  };

  private getEndpoint(cardType: string): string {
    const endpoint = this.ENDPOINT_MAP[cardType];
    if (!endpoint) throw new Error(`Unknown card type: ${cardType}`);
    return `${environment.apiUrl}${endpoint}`;
  }

  getCard(cardType: string, id: number, expand?: string): Observable<unknown> {
    let params = new HttpParams();
    if (expand) {
      params = params.set('expand', expand);
    }
    return this.http.get(`${this.getEndpoint(cardType)}/${id}`, {
      params,
      withCredentials: true,
    });
  }

  updateCard(cardType: string, id: number, body: unknown): Observable<unknown> {
    return this.savingCard(cardType, this.http.put(`${this.getEndpoint(cardType)}/${id}`, body, {
      withCredentials: true,
    }));
  }

  bulkCreate(cardType: string, body: unknown[]): Observable<unknown> {
    return this.savingCard(cardType, this.http.post(`${this.getEndpoint(cardType)}/bulk`, body, {
      withCredentials: true,
    }));
  }

  deleteCard(cardType: string, id: number): Observable<void> {
    return this.savingCard(cardType, this.http.delete<void>(`${this.getEndpoint(cardType)}/${id}`, {
      withCredentials: true,
    }));
  }

  restoreCard(cardType: string, id: number): Observable<unknown> {
    return this.savingCard(cardType, this.http.post(`${this.getEndpoint(cardType)}/${id}/restore`, {}, {
      withCredentials: true,
    }));
  }

  /** Drops the shared list of adversaries. Also after a failure, because the change may still have arrived. */
  private savingCard<T>(cardType: string, request$: Observable<T>): Observable<T> {
    if (cardType !== 'adversary' && cardType !== 'feature') return request$;
    return request$.pipe(finalize(() => this.adversaryService.clearCache()));
  }
}
