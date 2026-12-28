import { HttpErrorResponse } from '@angular/common/http';

/** 0 if there was no answer. */
export function statusOf(error: unknown): number {
  return error instanceof HttpErrorResponse ? error.status : 0;
}

/** The server has said no, so it has not made the change. Without a login it wasn't even asked. */
export function isRefused(error: unknown): boolean {
  const status = statusOf(error);
  return status >= 400 && status < 500;
}

/** Refused, and it would be again. After a login the same can work. */
export function isRefusedForGood(error: unknown): boolean {
  return isRefused(error) && statusOf(error) !== 401;
}

export function isGone(error: unknown): boolean {
  return statusOf(error) === 404;
}

/** What is wrong with single values of a request, by their names. */
export function fieldErrorsOf(error: unknown): Record<string, string> | undefined {
  return statusOf(error) === 400 ? bodyOf<{ fieldErrors?: Record<string, string> }>(error)?.fieldErrors : undefined;
}

/** The server's name for what went wrong, such as "Readers Changed". */
export function errorNameOf(error: unknown): string | undefined {
  return bodyOf<{ error?: string }>(error)?.error;
}

/** What the server sent with an error, for a part of it that has no function here. */
export function bodyOf<T>(error: unknown): T | null {
  return error instanceof HttpErrorResponse ? (error.error as T | null) : null;
}
