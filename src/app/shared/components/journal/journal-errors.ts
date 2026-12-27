import { HttpErrorResponse } from '@angular/common/http';

/** The server has said no, so it has not made the change. Without a login it wasn't even asked. */
export function isRefused(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500;
}

/** Refused, and it would be again. After a login the same can work. */
export function isRefusedForGood(error: unknown): boolean {
  return isRefused(error) && (error as HttpErrorResponse).status !== 401;
}

export function isGone(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

/** What is wrong with single values of a request, by their names. */
export function fieldErrorsOf(error: unknown): Record<string, string> | undefined {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) return undefined;
  return (error.error as { fieldErrors?: Record<string, string> } | null)?.fieldErrors;
}
