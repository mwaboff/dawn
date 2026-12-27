import { HttpErrorResponse } from '@angular/common/http';

import { fieldErrorsOf } from '../../../utils/http-error.utils';
import { isReadersChanged } from '../readers-changed';

/** Why a line is not saved, to go on "Not saved: ..." */
export const READERS_CHANGED = 'who would see this line has changed';
export const NO_LONGER_LIVE = 'players no longer saw you type it';

/** In the server's words where it has any for a user. */
export function refusalOf(error: unknown): string {
  if (isReadersChanged(error)) return READERS_CHANGED;
  const { message } = ((error as HttpErrorResponse).error ?? {}) as { message?: string };
  return Object.values(fieldErrorsOf(error) ?? {}).join('. ') || message || 'the server doesn’t take it';
}
