import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { routes } from './app.routes';
import { authSessionGuard } from './core/guards/auth-session.guard';
import { classicSheetGuard } from './core/guards/sheet-layout.guard';
import { unsavedChangesGuard } from './core/guards/unsaved-changes.guard';
import { encounterBuilderMatcher } from './features/encounters/encounter-routes';

describe('App Routes', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
  });

  it('should have authSessionGuard on root route', () => {
    const rootRoute = routes.find(r => r.path === '');
    expect(rootRoute).toBeDefined();
    expect(rootRoute?.canActivateChild).toContain(authSessionGuard);
  });

  it('should have child routes under root', () => {
    const rootRoute = routes.find(r => r.path === '');
    expect(rootRoute?.children).toBeDefined();
    expect(rootRoute?.children?.length).toBeGreaterThan(0);
  });

  it('should have home route as child', () => {
    const rootRoute = routes.find(r => r.path === '');
    const homeRoute = rootRoute?.children?.find(r => r.path === '');
    expect(homeRoute).toBeDefined();
  });

  it('should have auth route as child', () => {
    const rootRoute = routes.find(r => r.path === '');
    const authRoute = rootRoute?.children?.find(r => r.path === 'auth');
    expect(authRoute).toBeDefined();
  });

  it('should have create-character route', () => {
    const guardedRoute = routes.find(r => r.path === '' && r.canActivateChild);
    const createCharRoute = guardedRoute?.children?.find(
      r => r.path === 'create-character'
    );
    expect(createCharRoute).toBeDefined();
  });

  it('should have gm-screen route as child', () => {
    const guardedRoute = routes.find(r => r.path === '' && r.canActivateChild);
    const gmScreenRoute = guardedRoute?.children?.find(r => r.path === 'gm-screen');
    expect(gmScreenRoute).toBeDefined();
  });

  it.each(['/encounters/new', '/encounters/5/edit'])('should ask before leaving %s with unsaved changes', async url => {
    const router = TestBed.inject(Router);
    await navigateAndFlushSession(router, url);
    const builder = router.routerState.snapshot.root.firstChild?.firstChild?.routeConfig;
    expect(builder?.canDeactivate).toEqual([unsavedChangesGuard]);
  });

  it('should ask before leaving a fight with unsaved changes', () => {
    const guardedRoute = routes.find(r => r.path === '' && r.canActivateChild);
    const runRoute = guardedRoute?.children?.find(r => r.path === 'encounters/:id/run');
    expect(runRoute?.canDeactivate).toEqual([unsavedChangesGuard]);
  });

  it.each([['reference', 'Reference'], ['gm-screen', 'GM Screen']])('should give /%s the title its link in the menu has', (path, title) => {
    const guardedRoute = routes.find(r => r.path === '' && r.canActivateChild);
    expect(guardedRoute?.children?.find(r => r.path === path)?.title).toBe(title);
  });

  it('should have preferences route as child', () => {
    const guardedRoute = routes.find(r => r.path === '' && r.canActivateChild);
    const preferencesRoute = guardedRoute?.children?.find(r => r.path === 'preferences');
    expect(preferencesRoute).toBeDefined();
  });

  // Both routes share the same path -- see sheet-layout.guard.ts for why a `canMatch` guard
  // returning false falls through to the next sibling route rather than blocking navigation.
  it('should have the classic character/:id route declared before the beta one, guarded by classicSheetGuard', () => {
    const guardedRoute = routes.find(r => r.path === '' && r.canActivateChild);
    const children = guardedRoute?.children ?? [];
    const characterRoutes = children.filter(r => r.path === 'character/:id');
    expect(characterRoutes.length).toBe(2);
    expect(characterRoutes[0]?.canMatch).toContain(classicSheetGuard);
    expect(characterRoutes.map(route => route.canDeactivate)).toEqual([[unsavedChangesGuard], [unsavedChangesGuard]]);
  });

  it('should ask before unsaved notes on the campaign gm-screen are lost', () => {
    const children = routes.find(r => r.path === '' && r.canActivateChild)?.children ?? [];

    expect(children.find(r => r.path === 'campaign/:id/gm-screen')?.canDeactivate).toEqual([unsavedChangesGuard]);
  });

  it('should have campaign/:id/gm-screen route declared before campaign/:id', () => {
    const guardedRoute = routes.find(r => r.path === '' && r.canActivateChild);
    const children = guardedRoute?.children ?? [];
    const campaignGmScreenIdx = children.findIndex(r => r.path === 'campaign/:id/gm-screen');
    const campaignIdx = children.findIndex(r => r.path === 'campaign/:id');
    expect(campaignGmScreenIdx).toBeGreaterThanOrEqual(0);
    expect(campaignIdx).toBeGreaterThanOrEqual(0);
    expect(campaignGmScreenIdx).toBeLessThan(campaignIdx);
  });

  // authSessionGuard calls AuthService.checkSession() (a real HTTP GET) on every navigation --
  // the request must be flushed or navigateByUrl() never settles and the test times out.
  async function navigateAndFlushSession(router: Router, url: string): Promise<boolean> {
    const httpMock = TestBed.inject(HttpTestingController);
    const navPromise = router.navigateByUrl(url);
    // The guard's HTTP call is issued asynchronously once the router starts processing the
    // navigation, so a tick must pass before the request exists to flush.
    await new Promise(resolve => setTimeout(resolve, 0));
    httpMock.expectOne(r => r.url.includes('/auth/me')).flush(null);
    return navPromise;
  }

  it('should resolve /campaign/5/gm-screen to the campaign gm-screen route, not campaign/:id', async () => {
    const router = TestBed.inject(Router);
    await navigateAndFlushSession(router, '/campaign/5/gm-screen');
    const activated = router.routerState.snapshot.root.firstChild?.firstChild;
    expect(activated?.routeConfig?.path).toBe('campaign/:id/gm-screen');
  });

  it('should resolve /campaign/5/journal to the Journal, whose name says no more than that', async () => {
    const router = TestBed.inject(Router);
    await navigateAndFlushSession(router, '/campaign/5/journal?page=k3');
    const activated = router.routerState.snapshot.root.firstChild?.firstChild;
    expect(activated?.routeConfig?.path).toBe('campaign/:id/journal');
    expect(activated?.routeConfig?.canDeactivate).toEqual([unsavedChangesGuard]);
    expect(activated?.title).toBe('Journal');
  });

  it('should still resolve /campaign/5 to the plain campaign route', async () => {
    const router = TestBed.inject(Router);
    await navigateAndFlushSession(router, '/campaign/5');
    const activated = router.routerState.snapshot.root.firstChild?.firstChild;
    expect(activated?.routeConfig?.path).toBe('campaign/:id');
  });

  it.each([
    ['/encounters/new', null, 'Build an Encounter'],
    ['/encounters/5/edit', '5', 'Edit Encounter'],
  ])('should resolve %s to the builder', async (url, id, title) => {
    const router = TestBed.inject(Router);
    await navigateAndFlushSession(router, url);
    const activated = router.routerState.snapshot.root.firstChild?.firstChild;
    expect(activated?.routeConfig?.matcher).toBe(encounterBuilderMatcher);
    expect(activated?.paramMap.get('id')).toBe(id);
    expect(activated?.title).toBe(title);
  });

  it('should resolve /encounters/5/run to the run route, not encounters/:id/edit', async () => {
    const router = TestBed.inject(Router);
    await navigateAndFlushSession(router, '/encounters/5/run');
    const activated = router.routerState.snapshot.root.firstChild?.firstChild;
    expect(activated?.routeConfig?.path).toBe('encounters/:id/run');
  });

  it('should resolve /items/new to the create route, not the edit route', async () => {
    const router = TestBed.inject(Router);
    await navigateAndFlushSession(router, '/items/new');
    const activated = router.routerState.snapshot.root.firstChild?.firstChild;
    expect(activated?.routeConfig?.path).toBe('items/new');
  });

  it('should resolve /items/weapon/5/edit to the edit route, carrying the kind', async () => {
    const router = TestBed.inject(Router);
    await navigateAndFlushSession(router, '/items/weapon/5/edit');
    const activated = router.routerState.snapshot.root.firstChild?.firstChild;
    expect(activated?.routeConfig?.path).toBe('items/:type/:id/edit');
    expect(activated?.paramMap.get('type')).toBe('weapon');
    expect(activated?.paramMap.get('id')).toBe('5');
  });

  it('should set a title on every child route except the home route and redirects', () => {
    const guardedRoute = routes.find(r => r.path === '' && r.canActivateChild);
    const children = guardedRoute?.children ?? [];
    const missingTitle = children.filter(
      r => r.path !== '' && !r.redirectTo && !r.title
    );
    expect(missingTitle.map(r => r.path)).toEqual([]);
  });
});
