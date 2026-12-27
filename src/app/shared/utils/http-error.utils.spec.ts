import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { errorNameOf, fieldErrorsOf, isGone, isRefused, isRefusedForGood, statusOf } from './http-error.utils';

describe('what an error of a request means', () => {
  const answered = (status: number, error: unknown = null) => new HttpErrorResponse({ status, error });

  it.each([
    ['no answer', answered(0), [0, false, false, false]],
    ['something else than an answer', new Error('Timeout'), [0, false, false, false]],
    ['a wrong value', answered(400), [400, true, true, false]],
    ['no login', answered(401), [401, true, false, false]],
    ['nothing there', answered(404), [404, true, true, true]],
    ['a broken server', answered(500), [500, false, false, false]],
  ])('%s', (_, error, expected) => {
    expect([statusOf(error), isRefused(error), isRefusedForGood(error), isGone(error)]).toEqual(expected);
  });

  it('has what is wrong with single values, for a wrong value only', () => {
    const body = { fieldErrors: { title: 'is too long' } };
    expect(fieldErrorsOf(answered(400, body))).toEqual({ title: 'is too long' });
    expect(fieldErrorsOf(answered(409, body))).toBeUndefined();
    expect(fieldErrorsOf(answered(400))).toBeUndefined();
  });

  it('has the name that the server gives it', () => {
    expect(errorNameOf(answered(409, { error: 'Readers Changed' }))).toBe('Readers Changed');
    expect(errorNameOf(answered(502, null))).toBeUndefined();
    expect(errorNameOf(new Error('Timeout'))).toBeUndefined();
  });
});
