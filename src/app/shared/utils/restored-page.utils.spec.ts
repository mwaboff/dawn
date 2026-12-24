import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, defer, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../core/services/auth.service';
import { checkUserOnRestoredPage } from './restored-page.utils';
import { ANSWER_TIMEOUT_MS } from './save-queue';

describe('checkUserOnRestoredPage', () => {
  const user = signal<{ id: number } | null>(null);
  const askServer = vi.fn<() => Observable<{ id: number } | null>>();
  const reload = vi.fn();

  const isVisible = () => document.documentElement.style.opacity !== '0';
  const showPage = (persisted = true) => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
  /** The real service also changes `user`, except when the server can't be reached. */
  const answer = (signedIn: { id: number } | null) => {
    user.set(signedIn);
    return of(signedIn);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('location', { reload });
    reload.mockReset();
    askServer.mockReset();
    user.set({ id: 1 });
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { user, checkSession: () => defer(askServer) } }] });
    TestBed.runInInjectionContext(() => checkUserOnRestoredPage());
  });

  afterEach(() => {
    // Uses up the listener that a real reload would take with it.
    window.dispatchEvent(new Event('beforeunload'));
    document.documentElement.style.opacity = '';
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('leaves the page as it is for the same user', () => {
    askServer.mockImplementation(() => answer({ id: 1 }));

    showPage();
    vi.advanceTimersByTime(60_000);

    expect(isVisible()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    expect(askServer).toHaveBeenCalledTimes(1);
  });

  it.each([
    { name: 'nobody is signed in', signedIn: null },
    { name: 'someone else is signed in', signedIn: { id: 2 } },
  ])('keeps the page out of sight and loads it again when $name', ({ signedIn }) => {
    askServer.mockImplementation(() => answer(signedIn));

    showPage();

    expect(isVisible()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('asks nobody about unsaved changes when it loads the page again', () => {
    const onBeforeUnload = vi.fn();
    window.addEventListener('beforeunload', onBeforeUnload);
    askServer.mockImplementation(() => answer(null));

    showPage();
    window.dispatchEvent(new Event('beforeunload'));

    expect(onBeforeUnload).not.toHaveBeenCalled();
    window.removeEventListener('beforeunload', onBeforeUnload);
  });

  it('keeps the page out of sight until the server answers', () => {
    const slow = new Subject<{ id: number }>();
    askServer.mockReturnValue(slow);

    showPage();
    expect(isVisible()).toBe(false);

    slow.next({ id: 1 });
    expect(isVisible()).toBe(true);
  });

  it('shows the page without an answer, and asks again', () => {
    askServer.mockReturnValueOnce(new Subject());
    askServer.mockReturnValueOnce(of(null));
    askServer.mockImplementation(() => answer(null));

    showPage();
    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
    expect(isVisible()).toBe(true);
    expect(reload).not.toHaveBeenCalled();

    vi.advanceTimersByTime(10_000);
    expect(askServer).toHaveBeenCalledTimes(3);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('asks nothing for a normal page load, or on a page of a guest', () => {
    showPage(false);
    user.set(null);
    showPage();

    expect(askServer).not.toHaveBeenCalled();
  });
});
