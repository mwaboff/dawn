import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { SignOut } from '../services/sign-out.service';
import { unsavedChangesGuard } from './unsaved-changes.guard';

describe('unsavedChangesGuard', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient()] }));

  const leave = (answer: boolean | Promise<boolean>) => TestBed.runInInjectionContext(() =>
    unsavedChangesGuard(
      { canLeave: () => answer }, {} as ActivatedRouteSnapshot, {} as RouterStateSnapshot, {} as RouterStateSnapshot,
    ));

  it('lets the page decide', () => {
    expect(leave(true)).toBe(true);
    expect(leave(false)).toBe(false);
  });

  it('leaves the question to the sign-out, and the page only once that is done', () => {
    const signOut = TestBed.inject(SignOut);
    signOut.isUnderway.set(true);
    expect(leave(true)).toBe(false);

    signOut.isSignedOut.set(true);
    expect(leave(false)).toBe(true);
  });

  it('has nobody to ask where the visitor is asked to sign in instead of seeing the page', () => {
    const route = {} as ActivatedRouteSnapshot;
    const state = {} as RouterStateSnapshot;
    expect(TestBed.runInInjectionContext(() => unsavedChangesGuard(null, route, state, state))).toBe(true);
  });

  it('waits for an answer that takes time', async () => {
    await expect(leave(Promise.resolve(false))).resolves.toBe(false);
  });
});
