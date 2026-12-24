import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { first, switchMap, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { areQueuesWaiting } from '../../shared/utils/save-queue';
import { AuthService } from '../services/auth.service';

/**
 * Sends a change only for the user who made it. While the app doesn't know who is signed in, the change
 * waits. If it is somebody else by then, it fails as if the server had answered 401.
 *
 * Signing in and out never waits, because it is what settles who is signed in.
 */
export const sameUserInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.method === 'GET' || request.url.startsWith(`${environment.apiUrl}/auth/`)) return next(request);

  const { user } = inject(AuthService);
  const madeBy = user()?.id;

  return areQueuesWaiting.pipe(
    first(isWaiting => !isWaiting),
    switchMap(() => (user()?.id === madeBy ? next(request) : throwError(() => new HttpErrorResponse({ status: 401, url: request.url })))),
  );
};
