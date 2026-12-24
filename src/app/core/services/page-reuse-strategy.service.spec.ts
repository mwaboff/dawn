import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, RouteReuseStrategy, Router, RouterOutlet, Routes, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { appConfig } from '../../app.config';
import { encounterBuilderMatcher } from '../../features/encounters/encounter-routes';
import { PageReuseStrategy } from './page-reuse-strategy.service';

/** Reads the address once, as most pages do. */
@Component({ selector: 'app-test-page', template: '{{ id }}', changeDetection: ChangeDetectionStrategy.OnPush })
class TestPage {
  readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
}

@Component({ selector: 'app-test-parent', template: '<router-outlet />', imports: [RouterOutlet], changeDetection: ChangeDetectionStrategy.OnPush })
class TestParent {}

describe('PageReuseStrategy', () => {
  describe('with pages that read the address once', () => {
    const mayLeave = vi.fn((page: TestPage) => page.id !== 'unsaved');
    const routes: Routes = [
      { path: 'character/:id', component: TestPage, canDeactivate: [mayLeave] },
      { matcher: encounterBuilderMatcher, component: TestPage },
      { path: 'admin', component: TestParent, children: [{ path: 'users/:id', component: TestPage }] },
    ];
    let harness: RouterTestingHarness;

    beforeEach(async () => {
      mayLeave.mockClear();
      TestBed.configureTestingModule({
        providers: [provideRouter(routes), { provide: RouteReuseStrategy, useClass: PageReuseStrategy }],
      });
      harness = await RouterTestingHarness.create();
    });

    it('builds the page anew for another id', async () => {
      const first = await harness.navigateByUrl('/character/1', TestPage);
      const second = await harness.navigateByUrl('/character/2', TestPage);

      expect(second).not.toBe(first);
      expect(second.id).toBe('2');
    });

    it('asks the page before replacing it, and keeps it when it refuses', async () => {
      const page = await harness.navigateByUrl('/character/unsaved', TestPage);

      expect(await TestBed.inject(Router).navigateByUrl('/character/2')).toBe(false);
      expect(mayLeave).toHaveBeenCalledTimes(1);
      expect(harness.routeDebugElement!.componentInstance).toBe(page);
    });

    it('keeps the page when only the query changes', async () => {
      const page = await harness.navigateByUrl('/character/1?tab=notes', TestPage);

      expect(await harness.navigateByUrl('/character/1?tab=cards', TestPage)).toBe(page);
    });

    it('keeps the form of a new encounter when it gets its address, and builds it anew on the way back', async () => {
      const form = await harness.navigateByUrl('/encounters/new', TestPage);
      expect(await harness.navigateByUrl('/encounters/5/edit', TestPage)).toBe(form);

      expect(await harness.navigateByUrl('/encounters/new', TestPage)).not.toBe(form);
    });

    it('builds only the part of the page that the id belongs to', async () => {
      const parent = await harness.navigateByUrl('/admin/users/1', TestParent);
      expect(await harness.navigateByUrl('/admin/users/2', TestParent)).toBe(parent);

      expect(harness.routeNativeElement!.textContent).toContain('2');
    });
  });

  it('is what the app uses', () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });

    expect(TestBed.inject(RouteReuseStrategy)).toBeInstanceOf(PageReuseStrategy);
  });
});
