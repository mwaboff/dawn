import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { UnsavedChanges } from '../../shared/services/unsaved-changes.service';

/** Lets {@link UnsavedChanges} see every request that changes something. */
export const watchChanges: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' ? next(request) : inject(UnsavedChanges).watchRequest(next(request));
