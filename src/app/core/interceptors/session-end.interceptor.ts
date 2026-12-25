import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';

import { environment } from '../../../environments/environment';
import { SignInReturn } from '../services/sign-in-return.service';

/** Notices that the session has ended while a page is open. `/auth/…` answers for itself. */
export const noticeSessionEnd: HttpInterceptorFn = (request, next) => {
  if (request.url.startsWith(`${environment.apiUrl}/auth/`)) return next(request);

  const signInReturn = inject(SignInReturn);
  return next(request).pipe(tap({
    error: (err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 401) signInReturn.onRequestRefused();
    },
  }));
};
