import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { first, switchMap, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { areQueuesWaiting } from '../../shared/utils/save-queue';
import { AuthService } from '../services/auth.service';

/** What settles who is signed in, so it can't wait for that. */
const NEVER_WAITS = ['/auth/dev-login', '/auth/logout'].map(path => `${environment.apiUrl}${path}`);

/**
 * Sends a change only for the user who made it. While the app doesn't know who is signed in, the change
 * waits. If it is somebody else by then, it fails as if the server had answered 401.
 */
export const sameUserInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.method === 'GET' || NEVER_WAITS.includes(request.url)) return next(request);

  const { user } = inject(AuthService);
  const madeBy = user()?.id;

  return areQueuesWaiting.pipe(
    first(isWaiting => !isWaiting),
    switchMap(() => (user()?.id === madeBy ? next(request) : throwError(() => new HttpErrorResponse({ status: 401, url: request.url })))),
  );
};
