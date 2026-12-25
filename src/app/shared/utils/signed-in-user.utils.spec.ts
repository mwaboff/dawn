import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, Observable, Subject, defer, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../core/services/auth.service';
import { watchSignedInUser } from './signed-in-user.utils';
import { ANSWER_TIMEOUT_MS, SaveQueue, areQueuesWaiting } from './save-queue';

describe('watchSignedInUser', () => {
  const user = signal<{ id: number } | null>(null);
  const askServer = vi.fn<() => Observable<{ id: number } | null>>();
  const reload = vi.fn();

  const isVisible = () => document.body.style.opacity !== '0';
  const showPage = (persisted = true) => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
  const signInElsewhere = (id: number) => window.dispatchEvent(new StorageEvent('storage', { key: 'last-login', newValue: String(id) }));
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
    TestBed.runInInjectionContext(() => watchSignedInUser());
  });

  afterEach(() => {
    document.body.style.opacity = '';
    areQueuesWaiting.next(false);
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
    // With `capture`, listeners run here in the order they were added, as they do in a browser without it.
    window.addEventListener('beforeunload', onBeforeUnload, { capture: true });
    askServer.mockImplementation(() => answer(null));

    showPage();
    window.dispatchEvent(new Event('beforeunload'));

    expect(onBeforeUnload).not.toHaveBeenCalled();
    window.removeEventListener('beforeunload', onBeforeUnload, { capture: true });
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

  it('stops asking when the user signs out in the app meanwhile', () => {
    askServer.mockReturnValue(of(null));
    showPage();

    user.set(null);
    vi.advanceTimersByTime(60_000);

    expect(askServer).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    expect(areQueuesWaiting.value).toBe(false);
  });

  describe('when someone signs in in another tab', () => {
    it('loads the page again for the new user, and sends nothing until it is gone', () => {
      askServer.mockImplementation(() => answer({ id: 2 }));

      signInElsewhere(2);

      expect(isVisible()).toBe(false);
      expect(reload).toHaveBeenCalledTimes(1);
      expect(areQueuesWaiting.value).toBe(true);
    });

    it('leaves the sign-in page for the home page', () => {
      const assign = vi.fn();
      vi.stubGlobal('location', { pathname: '/auth', assign, reload });
      askServer.mockImplementation(() => answer({ id: 2 }));

      signInElsewhere(2);

      expect(assign).toHaveBeenCalledWith('/');
      expect(reload).not.toHaveBeenCalled();
    });

    it('leaves the sign-in page for the page that asked for it', () => {
      const assign = vi.fn();
      vi.stubGlobal('location', { pathname: '/auth', search: '?returnTo=%2Freference%3Fq%3Daxe', assign, reload });
      askServer.mockImplementation(() => answer({ id: 2 }));

      signInElsewhere(2);

      expect(assign).toHaveBeenCalledWith('/reference?q=axe');
    });

    it('asks nothing when it is the same user', () => {
      signInElsewhere(1);
      expect(askServer).not.toHaveBeenCalled();
    });

    it('goes on when the server still knows the same user', () => {
      askServer.mockImplementation(() => answer({ id: 1 }));

      signInElsewhere(2);

      expect(isVisible()).toBe(true);
      expect(reload).not.toHaveBeenCalled();
      expect(areQueuesWaiting.value).toBe(false);
    });

    it('leaves the page of a guest alone, and other things kept on the device', () => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'something-else', newValue: '2' }));
      window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }));
      user.set(null);
      signInElsewhere(2);

      expect(askServer).not.toHaveBeenCalled();
    });
  });

  describe('a change that waits to be saved', () => {
    let first: Subject<unknown>;
    const send = vi.fn(() => of('saved'));
    const settled = vi.fn();

    /** The page is left while the change waits behind another one, whose answer comes after the return. */
    beforeEach(() => {
      send.mockClear();
      settled.mockReset();
      first = new Subject();
      const queue = new SaveQueue(() => EMPTY, () => user()?.id === 1);
      queue.add(first).subscribe();
      queue.add(defer(send)).subscribe({ next: settled, error: settled });
    });

    it('goes out once for the same user, when the server has answered', () => {
      const session = new Subject<{ id: number }>();
      askServer.mockReturnValue(session);
      showPage();
      first.complete();
      expect(send).not.toHaveBeenCalled();

      session.next({ id: 1 });
      session.complete();

      expect(send).toHaveBeenCalledTimes(1);
      expect(settled).toHaveBeenCalledWith('saved');
    });

    it.each([null, { id: 2 }])('never goes out when the page now belongs to %o', signedIn => {
      const session = new Subject<{ id: number } | null>();
      askServer.mockReturnValue(session);
      showPage();
      first.complete();

      user.set(signedIn);
      session.next(signedIn);
      session.complete();

      expect(send).not.toHaveBeenCalled();
    });

    it('keeps waiting without a connection, also when the page is restored again', () => {
      askServer.mockReturnValue(of(null));
      showPage();
      first.complete();
      showPage();
      vi.advanceTimersByTime(3 * ANSWER_TIMEOUT_MS);
      expect(send).not.toHaveBeenCalled();
      expect(settled).not.toHaveBeenCalled();

      askServer.mockImplementation(() => answer({ id: 1 }));
      vi.advanceTimersByTime(5_000);

      expect(send).toHaveBeenCalledTimes(1);
    });
  });

  it('asks nothing for a normal page load, or on a page of a guest', () => {
    showPage(false);
    user.set(null);
    showPage();

    expect(askServer).not.toHaveBeenCalled();
  });
});
