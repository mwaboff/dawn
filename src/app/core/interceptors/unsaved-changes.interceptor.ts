import { HttpContextToken, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { UnsavedChanges } from '../../shared/services/unsaved-changes.service';

/** For a request whose text is not lost when it fails. Its service says itself if the device has no copy. */
export const IS_KEPT_ON_DEVICE = new HttpContextToken(() => false);

/** Lets {@link UnsavedChanges} see every request with a change that could be lost. */
export const watchChanges: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' || request.context.get(IS_KEPT_ON_DEVICE) ? next(request) : inject(UnsavedChanges).watchRequest(next(request));
