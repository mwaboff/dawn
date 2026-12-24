import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UnsavedChanges } from '../../shared/services/unsaved-changes.service';
import { unsavedChangesGuard } from '../guards/unsaved-changes.guard';
import { AuthService } from './auth.service';
import { SignOut } from './sign-out.service';

const canLeave = vi.fn(() => false);

@Component({ template: '' })
class Start {}
@Component({ template: '' })
class Form {
  readonly canLeave = canLeave;
}
@Component({ imports: [RouterOutlet], template: '<router-outlet />' })
class Shell {}

describe('SignOut', () => {
  let signOut: SignOut;
  let router: Router;
  let isSaving: boolean;
  let unsaved: string;
  let logout: { mock: { calls: unknown[] } };
  let pageAtLogout: string;
  const giveUp = vi.fn();
  const load = vi.fn();

  const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  const begin = () => {
    void signOut.start();
    return wait();
  };
  const answer = (yes: boolean) => {
    signOut.answer(yes);
    return wait();
  };
  const serverAnswers = (answer$: Observable<void>) => {
    logout = vi.spyOn(TestBed.inject(AuthService), 'logout').mockImplementation(() => {
      pageAtLogout = router.url;
      return answer$;
    });
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    vi.stubGlobal('location', { assign: load });
    [canLeave, giveUp, load].forEach(mock => mock.mockClear());
    isSaving = false;
    unsaved = '';
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        provideRouter([
          { path: '', pathMatch: 'full', component: Start },
          { path: 'other', component: Start },
          { path: 'edit', component: Form, canDeactivate: [unsavedChangesGuard] },
        ]),
      ],
    });
    router = TestBed.inject(Router);
    signOut = TestBed.inject(SignOut);
    TestBed.runInInjectionContext(() => TestBed.inject(UnsavedChanges).watch({
      about: () => 'form', isSaving: () => isSaving, unsavedText: () => unsaved, giveUp,
    }));
    TestBed.createComponent(Shell);
    void router.navigateByUrl('/edit');
    await wait();
    serverAnswers(of(undefined));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('ends the session, then leaves the page without another question', async () => {
    await begin();

    expect(logout.mock.calls).toHaveLength(1);
    expect(pageAtLogout).toBe('/edit');
    expect(router.url).toBe('/');
    expect(canLeave).not.toHaveBeenCalled();
    expect(signOut.isUnderway()).toBe(false);
  });

  it('waits for the changes that are being saved, and starts only once', async () => {
    isSaving = true;
    await begin();
    await begin();
    await wait(1000);
    expect(logout.mock.calls).toHaveLength(0);
    expect(signOut.isUnderway()).toBe(true);

    isSaving = false;
    await wait(50);
    expect(logout.mock.calls).toHaveLength(1);
  });

  it('stays on the page meanwhile, whatever is pressed', async () => {
    isSaving = true;
    await begin();
    void router.navigateByUrl('/other');
    await wait();
    expect(router.url).toBe('/edit');

    isSaving = false;
    await wait(50);
    expect(logout.mock.calls).toHaveLength(1);
    expect(router.url).toBe('/');
  });

  it('asks about what is not saved, and keeps everything on "Stay"', async () => {
    unsaved = 'Fear 5';
    await begin();
    expect(signOut.question()?.message).toBe('These changes are not saved and will be lost: Fear 5.');
    expect(signOut.question()?.confirmLabel).toBe('Sign out');

    await answer(false);

    expect(signOut.question()).toBeNull();
    expect(signOut.isUnderway()).toBe(false);
    expect(logout.mock.calls).toHaveLength(0);
    expect(giveUp).not.toHaveBeenCalled();
    expect(router.url).toBe('/edit');
  });

  it('signs out on "Sign out", and only then gives the changes up', async () => {
    unsaved = 'Fear 5';
    serverAnswers(new Observable(subscriber => {
      expect(giveUp).not.toHaveBeenCalled();
      subscriber.next();
      subscriber.complete();
    }));
    await begin();
    await answer(true);

    expect(giveUp).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/');
  });

  it('takes the question back when the changes are saved after all', async () => {
    unsaved = 'Fear 5';
    await begin();

    unsaved = '';
    await wait(50);

    expect(signOut.question()).toBeNull();
    expect(logout.mock.calls).toHaveLength(1);
  });

  describe('when the server does not end the session', () => {
    beforeEach(() => (unsaved = 'Fear 5'));

    it.each([
      ['refuses', throwError(() => new Error('500')), 0],
      ['never answers', NEVER, 5000],
    ])('says that the user is still signed in, and gives nothing up: it %s', async (_, answer$, ms) => {
      serverAnswers(answer$);
      await begin();
      await answer(true);
      await wait(ms);
      expect(signOut.question()?.title).toBe('You are still signed in');
      expect(signOut.question()?.message).toContain('Your changes are still here.');

      await answer(false);

      expect(giveUp).not.toHaveBeenCalled();
      expect(router.url).toBe('/edit');
      expect(signOut.isUnderway()).toBe(false);
    });

    it('tries again without asking about the changes again', async () => {
      serverAnswers(throwError(() => new Error('500')));
      await begin();
      await answer(true);
      serverAnswers(of(undefined));

      await answer(true);

      expect(signOut.question()).toBeNull();
      expect(router.url).toBe('/');
    });
  });

  it.each([
    ['cannot be loaded', () => Promise.reject(new Error('No such file')), 0],
    ['does not appear', () => new Promise<boolean>(() => undefined), 5000],
  ])('loads the app again when the start page %s', async (_, navigate, ms) => {
    vi.spyOn(router, 'navigate').mockImplementation(navigate);
    await begin();
    await wait(ms);

    expect(load).toHaveBeenCalledWith('/');
    expect(signOut.isUnderway()).toBe(false);
  });
});
