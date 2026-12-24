import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appConfig } from '../../app.config';
import { environment } from '../../../environments/environment';
import { areQueuesWaiting } from '../../shared/utils/save-queue';
import { AuthService } from '../services/auth.service';
import { sameUserInterceptor } from './same-user.interceptor';

describe('sameUserInterceptor', () => {
  const user = signal<{ id: number } | null>(null);
  const url = `${environment.apiUrl}/dh/encounters`;
  let http: HttpClient;
  let server: HttpTestingController;

  beforeEach(() => {
    user.set({ id: 1 });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([sameUserInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user } },
      ],
    });
    http = TestBed.inject(HttpClient);
    server = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    server.verify();
    areQueuesWaiting.next(false);
  });

  it('sends a change at once while the user is known', () => {
    http.post(url, {}).subscribe();
    server.expectOne(url);
  });

  it('holds a change while the app checks who is signed in, and sends it once for the same user', () => {
    areQueuesWaiting.next(true);
    http.post(url, {}).subscribe();
    server.expectNone(url);

    areQueuesWaiting.next(false);
    server.expectOne(url);
  });

  it('never sends a change for another user', () => {
    const failed = vi.fn<(error: HttpErrorResponse) => void>();
    areQueuesWaiting.next(true);
    http.post(url, {}).subscribe({ error: failed });

    user.set({ id: 2 });
    areQueuesWaiting.next(false);

    server.expectNone(url);
    expect(failed.mock.calls[0][0].status).toBe(401);
  });

  it('holds back choosing a username like any other change', () => {
    areQueuesWaiting.next(true);
    http.post(`${environment.apiUrl}/auth/choose-username`, {}).subscribe();
    server.expectNone(`${environment.apiUrl}/auth/choose-username`);
  });

  it('is part of the app', () => {
    TestBed.resetTestingModule().configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
    server = TestBed.inject(HttpTestingController);
    areQueuesWaiting.next(true);

    TestBed.inject(HttpClient).post(url, {}).subscribe();

    server.expectNone(url);
  });

  it('holds back neither what only reads nor signing out', () => {
    areQueuesWaiting.next(true);
    http.get(url).subscribe();
    http.post(`${environment.apiUrl}/auth/logout`, {}).subscribe();

    server.expectOne(url);
    server.expectOne(`${environment.apiUrl}/auth/logout`);
  });
});
