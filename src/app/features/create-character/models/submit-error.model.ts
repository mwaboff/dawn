export interface SubmitError {
  message: string;
  /** What the server said, when `message` describes the overall situation instead. */
  reason?: string;
  /** Details of an already created character that have not been saved. */
  unsaved?: string[];
  fieldErrors?: Record<string, string>;
}

const UNKNOWN_FAILURE = 'Failed to create character. Please try again.';

/** For a failure after the character exists: what is missing, and the server's reason if it gave one. */
export function partialSubmitError(err: unknown, unsaved: string[]): SubmitError {
  const { message, fieldErrors } = parseSubmitError(err);
  return {
    message: 'Your character was created, but these details were not saved.',
    reason: message === UNKNOWN_FAILURE ? undefined : message,
    fieldErrors,
    unsaved,
  };
}

export function parseSubmitError(err: unknown): SubmitError {
  const httpError = err as { error?: Record<string, unknown> };
  const body = httpError?.error;

  if (!body || typeof body !== 'object') {
    return { message: UNKNOWN_FAILURE };
  }

  const fieldErrors = body['fieldErrors'] as Record<string, string> | undefined;
  if (fieldErrors && typeof fieldErrors === 'object' && Object.keys(fieldErrors).length > 0) {
    return {
      message: (body['error'] as string) ?? 'Validation Failed',
      fieldErrors,
    };
  }

  if (typeof body['message'] === 'string') {
    return { message: body['message'] };
  }

  if (typeof body['error'] === 'string') {
    return { message: body['error'] };
  }

  return { message: UNKNOWN_FAILURE };
}
