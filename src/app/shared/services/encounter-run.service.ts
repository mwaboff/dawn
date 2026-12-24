import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AddEncounterRunAdversaryRequest,
  EncounterRunFilters,
  EncounterRunResponse,
  StartEncounterRunRequest,
  UpdateEncounterRunAdversaryRequest,
} from '../models/encounter-run-api.model';

/**
 * Encounter runs (`EncounterRun` / `EncounterRunAdversary`) -- the server-side live state for
 * *playing* a fight, distinct from the saved `Encounter` it was started from. Campaign-free by
 * design: `campaignId` is never required to start or play a run.
 */
@Injectable({ providedIn: 'root' })
export class EncounterRunService {
  private readonly http = inject(HttpClient);
  private readonly encountersBaseUrl = `${environment.apiUrl}/dh/encounters`;
  private readonly runsBaseUrl = `${environment.apiUrl}/dh/encounter-runs`;

  /** Omitting `campaignId` starts a standalone, campaign-free run. */
  startRun(encounterId: number, request: StartEncounterRunRequest = {}): Observable<EncounterRunResponse> {
    const body = request.campaignId !== undefined ? { campaignId: request.campaignId } : {};
    return this.http.post<EncounterRunResponse>(`${this.encountersBaseUrl}/${encounterId}/runs`, body, {
      withCredentials: true,
    });
  }

  /** Always expands every instance's full adversary stat block. */
  getRun(runId: number): Observable<EncounterRunResponse> {
    return this.http.get<EncounterRunResponse>(`${this.runsBaseUrl}/${runId}`, { withCredentials: true });
  }

  /** Adversary stat blocks are not expanded here. No `campaignId` returns the caller's own runs. */
  getRuns(filters: EncounterRunFilters = {}): Observable<EncounterRunResponse[]> {
    let params = new HttpParams();
    if (filters.status !== undefined) {
      params = params.set('status', filters.status);
    }
    if (filters.campaignId !== undefined) {
      params = params.set('campaignId', filters.campaignId);
    }

    return this.http.get<EncounterRunResponse[]>(this.runsBaseUrl, { params, withCredentials: true });
  }

  /** Partial update -- every provided field is an absolute value, never a delta. */
  updateAdversary(
    runId: number,
    instanceId: number,
    request: UpdateEncounterRunAdversaryRequest,
  ): Observable<EncounterRunResponse> {
    return this.http.patch<EncounterRunResponse>(`${this.runsBaseUrl}/${runId}/adversaries/${instanceId}`, request, {
      withCredentials: true,
    });
  }

  /** Repeating it adds them again, so never do that without knowing that the first try failed. */
  addAdversary(runId: number, request: AddEncounterRunAdversaryRequest): Observable<EncounterRunResponse> {
    return this.http.post<EncounterRunResponse>(`${this.runsBaseUrl}/${runId}/adversaries`, request, { withCredentials: true });
  }

  removeAdversary(runId: number, instanceId: number): Observable<EncounterRunResponse> {
    return this.http.delete<EncounterRunResponse>(`${this.runsBaseUrl}/${runId}/adversaries/${instanceId}`, {
      withCredentials: true,
    });
  }

  /** Clears every count of `spotlightsTaken` in the fight. */
  endGmTurn(runId: number): Observable<EncounterRunResponse> {
    return this.http.post<EncounterRunResponse>(`${this.runsBaseUrl}/${runId}/end-gm-turn`, {}, { withCredentials: true });
  }

  /** Changes nothing if the adversary has a condition of that name already. */
  addCondition(runId: number, instanceId: number, name: string): Observable<EncounterRunResponse> {
    return this.http.post<EncounterRunResponse>(`${this.runsBaseUrl}/${runId}/adversaries/${instanceId}/conditions`, { name }, {
      withCredentials: true,
    });
  }

  /** Changes nothing if the condition is gone already. */
  removeCondition(runId: number, instanceId: number, conditionId: number): Observable<EncounterRunResponse> {
    return this.http.delete<EncounterRunResponse>(
      `${this.runsBaseUrl}/${runId}/adversaries/${instanceId}/conditions/${conditionId}`,
      { withCredentials: true },
    );
  }

  completeRun(runId: number): Observable<EncounterRunResponse> {
    return this.http.post<EncounterRunResponse>(`${this.runsBaseUrl}/${runId}/complete`, {}, { withCredentials: true });
  }

  /** Makes a completed run active again, with everything as it was left. */
  reopenRun(runId: number): Observable<EncounterRunResponse> {
    return this.http.post<EncounterRunResponse>(`${this.runsBaseUrl}/${runId}/reopen`, {}, { withCredentials: true });
  }

  /** Starts an active run over in place, from the encounter as it is saved now. */
  resetRun(runId: number): Observable<EncounterRunResponse> {
    return this.http.post<EncounterRunResponse>(`${this.runsBaseUrl}/${runId}/reset`, {}, { withCredentials: true });
  }

  /** Hard delete -- discarding a run permanently removes it. */
  deleteRun(runId: number): Observable<void> {
    return this.http.delete<void>(`${this.runsBaseUrl}/${runId}`, { withCredentials: true });
  }
}
