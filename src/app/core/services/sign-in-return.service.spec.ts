import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signIn } from '../models/sign-in-copy.model';
import { AuthService } from './auth.service';
import { SignInReturn } from './sign-in-return.service';

describe('SignInReturn', () => {
  let service: SignInReturn;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideRouter([{ path: '**', children: [], data: signIn('reference') }])] });
    service = TestBed.inject(SignInReturn);
    router = TestBed.inject(Router);
  });

  afterEach(() => sessionStorage.clear());

  it('gives links nothing to bring back while no page asks', async () => {
    await router.navigateByUrl('/reference');
    expect(service.queryParams()).toBeNull();
  });

  it('gives links the address on screen, also after it changed', async () => {
    TestBed.inject(AuthService).clearUser();
    await router.navigateByUrl('/reference?q=axe');
    service.askFor(router.routerState.snapshot);
    expect(service.queryParams()).toEqual({ returnTo: '/reference?q=axe' });
    await router.navigateByUrl('/reference?q=bow');
    service.askFor(router.routerState.snapshot);
    expect(service.queryParams()).toEqual({ returnTo: '/reference?q=bow' });
  });

  it('leaves for the address, filters included', async () => {
    const address = '/reference?type=WEAPON&filters=%7B%22tier%22:2%7D';
    await service.leave(address);
    expect(router.url).toBe(address);
  });

  it.each([null, '//evil.example', '/auth'])('leaves for the home page with %s', async address => {
    await service.leave(address);
    expect(router.url).toBe('/');
  });

  it('passes the username page, with the address', async () => {
    await service.leave('/reference?q=axe', true);
    expect(router.parseUrl(router.url).queryParams).toEqual({ returnTo: '/reference?q=axe' });
    expect(router.url).toMatch(/^\/choose-username\?/);
  });

  it('leaves no address behind for the username page when there is none', async () => {
    await service.leave('//evil.example', true);
    expect(router.url).toBe('/choose-username');
  });

  it('gives a kept address back once', () => {
    service.keep('/reference?q=axe');
    expect(service.takeKept()).toBe('/reference?q=axe');
    expect(service.takeKept()).toBeNull();
  });

  it('forgets an earlier address when the next sign-in has none', () => {
    service.keep('/reference');
    service.keep(null);
    expect(service.takeKept()).toBeNull();
  });

  it('checks a kept address again', () => {
    sessionStorage.setItem('sign-in-return', '//evil.example');
    expect(service.takeKept()).toBeNull();
  });

  it('works without storage', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(() => service.keep('/reference')).not.toThrow();
    expect(service.takeKept()).toBeNull();
    get.mockRestore();
    set.mockRestore();
  });
});
