import { HttpErrorResponse } from '@angular/common/http';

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

/** Why, in the server's words. */
export function refusalOf(error: unknown): string {
  const { message, fieldErrors } = ((error as HttpErrorResponse).error ?? {}) as ErrorBody;
  return Object.values(fieldErrors ?? {}).join('. ') || message || '';
}
