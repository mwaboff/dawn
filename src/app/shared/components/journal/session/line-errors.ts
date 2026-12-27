import { HttpErrorResponse } from '@angular/common/http';

import { isReadersChanged } from '../readers-changed';

/** To go on "Couldn't save a line: ..." */
export const READERS_CHANGED = 'who can see it has changed';

interface ErrorBody {
  readonly message?: string;
  readonly fieldErrors?: Record<string, string>;
}

/** The server has said no, and would again. Without a login it wasn't even asked. */
export function isRefused(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500 && error.status !== 401;
}

export function isGone(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

/** Why, in the server's words where it has any for a user. */
export function refusalOf(error: unknown): string {
  if (isReadersChanged(error)) return READERS_CHANGED;
  const { message, fieldErrors } = ((error as HttpErrorResponse).error ?? {}) as ErrorBody;
  return Object.values(fieldErrors ?? {}).join('. ') || message || '';
}
