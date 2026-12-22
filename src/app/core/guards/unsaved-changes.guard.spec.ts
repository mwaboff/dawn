import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { unsavedChangesGuard } from './unsaved-changes.guard';

describe('unsavedChangesGuard', () => {
  const leave = (answer: boolean | Promise<boolean>) => TestBed.runInInjectionContext(() =>
    unsavedChangesGuard(
      { canLeave: () => answer }, {} as ActivatedRouteSnapshot, {} as RouterStateSnapshot, {} as RouterStateSnapshot,
    ));

  it('lets the page decide', () => {
    expect(leave(true)).toBe(true);
    expect(leave(false)).toBe(false);
  });

  it('waits for an answer that takes time', async () => {
    await expect(leave(Promise.resolve(false))).resolves.toBe(false);
  });
});
