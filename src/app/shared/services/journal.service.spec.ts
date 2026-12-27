import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { IS_KEPT_ON_DEVICE } from '../../core/interceptors/unsaved-changes.interceptor';
import { JournalService } from './journal.service';

const BASE = 'http://localhost:8080/api/dh/campaigns/7/journal';

describe('JournalService', () => {
  let service: JournalService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(JournalService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  type Call = (journal: JournalService) => Observable<unknown>;

  function send(call: Call) {
    call(service).subscribe();
    const { request } = httpMock.expectOne(() => true);
    return request;
  }

  const calls: [string, string, unknown, Call][] = [
    ['GET', '', null, s => s.getIndex(7)],
    ['GET', '?as=3', null, s => s.getIndex(7, 3)],
    ['GET', '/pages/k3', null, s => s.getPage(7, 'k3')],
    ['GET', '/pages/k3?as=3', null, s => s.getPage(7, 'k3', 3)],
    ['GET', '/search?q=inn', null, s => s.search(7, 'inn')],
    ['GET', '/search?as=3&q=inn', null, s => s.search(7, 'inn', 3)],
    ['GET', '/table', null, s => s.getTable(7)],
    ['GET', '/table?as=3', null, s => s.getTable(7, 3)],
    ['GET', '/status', null, s => s.getStatus(7)],
    ['PUT', '/pages/k3/seen', null, s => s.markSeen(7, 'k3')],
    ['POST', '/pages/m1/pings', { x: 0.4, y: 0.6 }, s => s.sendPing(7, 'm1', { x: 0.4, y: 0.6 })],
    ['GET', '/gm', null, s => s.getGmIndex(7)],
    ['GET', '/gm/pages/k3', null, s => s.getGmPage(7, 'k3')],
    ['GET', '/gm/search?q=inn', null, s => s.searchAsGm(7, 'inn')],
    ['POST', '/gm/pages', { kind: 'PERSON', title: 'Silas' }, s => s.createPage(7, { kind: 'PERSON', title: 'Silas' })],
    ['DELETE', '/gm/pages/k3', null, s => s.deletePage(7, 'k3')],
    [
      'PUT',
      '/gm/audience',
      { type: 'PART', id: 'x1', audience: { kind: 'ALL' }, openPage: true, readers: 'r1' },
      s => s.setAudience(7, { type: 'PART', id: 'x1', audience: { kind: 'ALL' }, openPage: true, readers: 'r1' }),
    ],
    [
      'PUT',
      '/gm/audience/undo',
      {
        now: [{ type: 'PAGE', id: 'k3', audience: { kind: 'ALL' } }],
        before: [{ type: 'PAGE', id: 'k3', audience: { kind: 'GM' } }],
        state: 's1',
        readers: 'r1',
      },
      s =>
        s.undoAudience(7, {
          now: [{ type: 'PAGE', id: 'k3', audience: { kind: 'ALL' } }],
          before: [{ type: 'PAGE', id: 'k3', audience: { kind: 'GM' } }],
          state: 's1',
        readers: 'r1',
        }),
    ],
    ['POST', '/gm/sessions', {}, s => s.startSession(7)],
    ['DELETE', '/gm/sessions/running', null, s => s.stopSession(7)],
    [
      'POST',
      '/gm/lines',
      { text: 'Bells', audience: { kind: 'ALL' }, live: true, key: 'k1' },
      s => s.addLine(7, { text: 'Bells', audience: { kind: 'ALL' }, live: true, key: 'k1' }),
    ],
    [
      'PUT',
      '/gm/lines/l1',
      { text: 'Bells', live: false, step: 2, readers: 'r' },
      s => s.editLine(7, 'l1', { text: 'Bells', live: false, step: 2, readers: 'r' }),
    ],
    ['DELETE', '/gm/lines/l1', null, s => s.deleteLine(7, 'l1')],
    ['PUT', '/gm/table', { pageId: 'k3', share: true }, s => s.showOnTable(7, { pageId: 'k3', share: true })],
    ['DELETE', '/gm/table', null, s => s.clearTable(7)],
    ['PUT', '/gm/fear', { shared: true }, s => s.shareFear(7, true)],
    ['PUT', '/gm/pictures/p4', { title: 'The harbor' }, s => s.renamePicture(7, 'p4', 'The harbor')],
    ['POST', '/gm/pages/m1/pins', { x: 0.1, y: 0.2 }, s => s.addPin(7, 'm1', { x: 0.1, y: 0.2 })],
    ['PUT', '/gm/pins/n1', { x: 0.1, y: 0.2 }, s => s.updatePin(7, 'n1', { x: 0.1, y: 0.2 })],
    ['DELETE', '/gm/pins/n1', null, s => s.deletePin(7, 'n1')],
  ];

  it.each(calls)('sends %s %s', (method, path, body, call) => {
    const request = send(call);

    expect(request.method).toBe(method);
    expect(request.urlWithParams).toBe(`${BASE}${path}`);
    expect(request.body).toEqual(body);
    expect(request.withCredentials).toBe(true);
  });

  it('sends the whole page', () => {
    const page = {
      version: 3,
      readers: 'r1',
      kind: 'PERSON' as const,
      title: 'Silas',
      summary: null,
      pictureId: null,
      sheetId: null,
      session: null,
      parts: [{ id: 'x1', heading: null, text: 'Owes money' }],
    };

    const request = send(s => s.updatePage(7, 'k3', page));

    expect(request.method).toBe('PUT');
    expect(request.url).toBe(`${BASE}/gm/pages/k3`);
    expect(request.body).toEqual(page);
  });

  it('uploads both files of a picture with its title', () => {
    const request = send(s => s.uploadPicture(7, new Blob(['a']), new Blob(['b']), 'The harbor'));

    const form = request.body as FormData;
    expect(request.url).toBe(`${BASE}/gm/pictures`);
    expect(form.get('large')).toBeInstanceOf(Blob);
    expect(form.get('small')).toBeInstanceOf(Blob);
    expect(form.get('title')).toBe('The harbor');
  });

  it('keeps an id from the address bar inside its own address', () => {
    const request = send(s => s.getPage(7, '../gm'));

    expect(request.url).toBe(`${BASE}/pages/..%2Fgm`);
  });

  it.each<[string, Call]>([
    ['having seen a page', s => s.markSeen(7, 'k3')],
    ['a ping', s => s.sendPing(7, 'm1', { x: 0, y: 0 })],
    ['a new pin, which stays on screen', s => s.addPin(7, 'm1', { x: 0, y: 0 })],
    ['a pin, which stays on screen', s => s.updatePin(7, 'n1', { x: 0, y: 0 })],
  ])('does not count %s as a change that could be lost', (_, call) => {
    expect(send(call).context.get(IS_KEPT_ON_DEVICE)).toBe(true);
  });

  it('gives the addresses the browser loads itself', () => {
    expect(service.pictureUrl(7, 'p4')).toBe(`${BASE}/pictures/p4`);
    expect(service.pictureUrl(7, 'p4', 'small')).toBe(`${BASE}/pictures/p4?size=small`);
  });
});
