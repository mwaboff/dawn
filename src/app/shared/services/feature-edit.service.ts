import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, finalize, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdminFeatureAction } from '../models/feature-action-api.model';
import { FeatureUpdateRequest, RawFeatureResponse } from '../models/feature-api.model';
import { AdversaryService } from './adversary.service';

@Injectable({ providedIn: 'root' })
export class FeatureEditService {
  private readonly http = inject(HttpClient);
  /** Its shared list shows every adversary's features, so changing a feature makes it outdated. */
  private readonly adversaryService = inject(AdversaryService);

  updateFeature(id: number, body: FeatureUpdateRequest): Observable<RawFeatureResponse> {
    return this.http.put<RawFeatureResponse>(
      `${environment.apiUrl}/dh/features/${id}`, body, { withCredentials: true }
    ).pipe(finalize(() => this.adversaryService.clearCache()));
  }

  deleteFeature(id: number): Observable<void> {
    return this.http.delete<void>(
      `${environment.apiUrl}/dh/features/${id}`, { withCredentials: true }
    ).pipe(finalize(() => this.adversaryService.clearCache()));
  }

  getActions(featureId: number): Observable<AdminFeatureAction[]> {
    return this.http.get<{ actions: AdminFeatureAction[] }>(
      `${environment.apiUrl}/dh/features/${featureId}/actions`, { withCredentials: true }
    ).pipe(map(({ actions }) => actions));
  }

  /** Replaces the whole list. An action that is left out is deleted, with what players saved for it. */
  replaceActions(featureId: number, actions: AdminFeatureAction[]): Observable<AdminFeatureAction[]> {
    return this.http.put<{ actions: AdminFeatureAction[] }>(
      `${environment.apiUrl}/dh/features/${featureId}/actions`, { actions }, { withCredentials: true }
    ).pipe(map(response => response.actions));
  }
}
