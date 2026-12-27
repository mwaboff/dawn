import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { IS_KEPT_ON_DEVICE } from '../../core/interceptors/unsaved-changes.interceptor';
import {
  AddJournalLineRequest,
  CreateJournalPageRequest,
  EditJournalLineRequest,
  GmJournalAddedLine,
  GmJournalFear,
  GmJournalIndex,
  GmJournalLine,
  GmJournalPage,
  GmJournalPin,
  GmJournalSavedPage,
  GmJournalSearchHit,
  GmJournalShown,
  JournalAudienceChange,
  JournalIndex,
  JournalPage,
  JournalPicture,
  JournalPinRequest,
  JournalPoint,
  JournalSearchHit,
  JournalSessionRequest,
  JournalStatus,
  JournalTable,
  SetJournalAudienceRequest,
  ShowOnTableRequest,
  UpdateJournalPageRequest,
} from '../models/journal-api.model';

/**
 * These are never counted as not saved by themselves. Losing one loses nothing that somebody typed, or whoever sent it
 * keeps that: a page or a line stays on the device until the server has it, and the open view names a pin that isn't saved.
 */
const NOTHING_TO_LOSE = new HttpContext().set(IS_KEPT_ON_DEVICE, true);

/**
 * The Journal of a campaign. Where a method takes `asUserId`, a GM gets exactly the answer that
 * player would get; a player leaves it out.
 */
@Injectable({ providedIn: 'root' })
export class JournalService {
  private readonly http = inject(HttpClient);

  getIndex(campaignId: number, asUserId?: number): Observable<JournalIndex> {
    return this.get(this.url(campaignId), asParams(asUserId));
  }

  getPage(campaignId: number, pageId: string, asUserId?: number): Observable<JournalPage> {
    return this.get(this.url(campaignId, 'pages', pageId), asParams(asUserId));
  }

  search(campaignId: number, query: string, asUserId?: number): Observable<JournalSearchHit[]> {
    return this.get(this.url(campaignId, 'search'), asParams(asUserId).set('q', query));
  }

  getTable(campaignId: number, asUserId?: number): Observable<JournalTable> {
    return this.get(this.url(campaignId, 'table'), asParams(asUserId));
  }

  getStatus(campaignId: number): Observable<JournalStatus> {
    return this.get(this.url(campaignId, 'status'));
  }

  markSeen(campaignId: number, pageId: string): Observable<void> {
    return this.http.put<void>(this.url(campaignId, 'pages', pageId, 'seen'), null, {
      context: NOTHING_TO_LOSE,
      withCredentials: true,
    });
  }

  sendPing(campaignId: number, mapId: string, point: JournalPoint): Observable<void> {
    return this.http.post<void>(this.url(campaignId, 'pages', mapId, 'pings'), point, {
      context: NOTHING_TO_LOSE,
      withCredentials: true,
    });
  }

  pictureUrl(campaignId: number, pictureId: string, size?: 'small'): string {
    const url = this.url(campaignId, 'pictures', pictureId);
    return size ? `${url}?size=${size}` : url;
  }

  getGmIndex(campaignId: number): Observable<GmJournalIndex> {
    return this.get(this.url(campaignId, 'gm'));
  }

  getGmPage(campaignId: number, pageId: string): Observable<GmJournalPage> {
    return this.get(this.url(campaignId, 'gm', 'pages', pageId));
  }

  searchAsGm(campaignId: number, query: string): Observable<GmJournalSearchHit[]> {
    return this.get(this.url(campaignId, 'gm', 'search'), new HttpParams().set('q', query));
  }

  createPage(campaignId: number, request: CreateJournalPageRequest): Observable<GmJournalPage> {
    return this.http.post<GmJournalPage>(this.url(campaignId, 'gm', 'pages'), request, {
      context: NOTHING_TO_LOSE,
      withCredentials: true,
    });
  }

  updatePage(
    campaignId: number,
    pageId: string,
    request: UpdateJournalPageRequest,
  ): Observable<GmJournalSavedPage> {
    return this.http.put<GmJournalSavedPage>(this.url(campaignId, 'gm', 'pages', pageId), request, {
      context: NOTHING_TO_LOSE,
      withCredentials: true,
    });
  }

  deletePage(campaignId: number, pageId: string): Observable<void> {
    return this.delete(this.url(campaignId, 'gm', 'pages', pageId));
  }

  setAudience(
    campaignId: number,
    request: SetJournalAudienceRequest,
  ): Observable<JournalAudienceChange> {
    return this.put(this.url(campaignId, 'gm', 'audience'), request);
  }

  /** Takes a change back, as the server gave it, if everything is still as it left it. */
  undoAudience(
    campaignId: number,
    change: JournalAudienceChange,
  ): Observable<JournalAudienceChange> {
    return this.put(this.url(campaignId, 'gm', 'audience', 'undo'), change);
  }

  startSession(campaignId: number, request: JournalSessionRequest = {}): Observable<GmJournalPage> {
    return this.post(this.url(campaignId, 'gm', 'sessions'), request);
  }

  stopSession(campaignId: number): Observable<void> {
    return this.delete(this.url(campaignId, 'gm', 'sessions', 'running'));
  }

  addLine(campaignId: number, request: AddJournalLineRequest): Observable<GmJournalAddedLine> {
    return this.http.post<GmJournalAddedLine>(this.url(campaignId, 'gm', 'lines'), request, {
      context: NOTHING_TO_LOSE,
      withCredentials: true,
    });
  }

  /** Sends the whole text. */
  editLine(
    campaignId: number,
    lineId: string,
    request: EditJournalLineRequest,
  ): Observable<GmJournalLine> {
    return this.http.put<GmJournalLine>(this.url(campaignId, 'gm', 'lines', lineId), request, {
      context: NOTHING_TO_LOSE,
      withCredentials: true,
    });
  }

  deleteLine(campaignId: number, lineId: string): Observable<void> {
    return this.delete(this.url(campaignId, 'gm', 'lines', lineId));
  }

  showOnTable(campaignId: number, request: ShowOnTableRequest): Observable<GmJournalShown> {
    return this.put(this.url(campaignId, 'gm', 'table'), request);
  }

  clearTable(campaignId: number): Observable<void> {
    return this.delete(this.url(campaignId, 'gm', 'table'));
  }

  shareFear(campaignId: number, shared: boolean): Observable<GmJournalFear> {
    return this.put(this.url(campaignId, 'gm', 'fear'), { shared });
  }

  /** Both files are JPEGs made in the browser. The one they were made from is never sent. */
  uploadPicture(
    campaignId: number,
    large: Blob,
    small: Blob,
    title: string,
  ): Observable<JournalPicture> {
    const form = new FormData();
    form.set('large', large, 'large.jpg');
    form.set('small', small, 'small.jpg');
    form.set('title', title);
    return this.http.post<JournalPicture>(this.url(campaignId, 'gm', 'pictures'), form, {
      context: NOTHING_TO_LOSE,
      withCredentials: true,
    });
  }

  renamePicture(campaignId: number, pictureId: string, title: string): Observable<JournalPicture> {
    return this.put(this.url(campaignId, 'gm', 'pictures', pictureId), { title });
  }

  addPin(campaignId: number, mapId: string, pin: JournalPinRequest): Observable<GmJournalPin> {
    return this.http.post<GmJournalPin>(this.url(campaignId, 'gm', 'pages', mapId, 'pins'), pin, {
      context: NOTHING_TO_LOSE,
      withCredentials: true,
    });
  }

  /** Replaces the whole pin: what is left out is cleared. */
  updatePin(campaignId: number, pinId: string, pin: JournalPinRequest): Observable<GmJournalPin> {
    return this.http.put<GmJournalPin>(this.url(campaignId, 'gm', 'pins', pinId), pin, {
      context: NOTHING_TO_LOSE,
      withCredentials: true,
    });
  }

  deletePin(campaignId: number, pinId: string): Observable<void> {
    return this.delete(this.url(campaignId, 'gm', 'pins', pinId));
  }

  private url(campaignId: number, ...path: string[]): string {
    const base = `${environment.apiUrl}/dh/campaigns/${campaignId}/journal`;
    return [base, ...path.map(encodeURIComponent)].join('/');
  }

  private get<T>(url: string, params?: HttpParams): Observable<T> {
    return this.http.get<T>(url, { params, withCredentials: true });
  }

  private post<T>(url: string, body: unknown): Observable<T> {
    return this.http.post<T>(url, body, { withCredentials: true });
  }

  private put<T>(url: string, body: unknown): Observable<T> {
    return this.http.put<T>(url, body, { withCredentials: true });
  }

  private delete<T>(url: string): Observable<T> {
    return this.http.delete<T>(url, { withCredentials: true });
  }
}

function asParams(asUserId: number | undefined): HttpParams {
  const params = new HttpParams();
  return asUserId === undefined ? params : params.set('as', asUserId);
}
