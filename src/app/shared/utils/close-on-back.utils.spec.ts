import { Location } from '@angular/common';
import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { closeOnBack, entriesOnTop } from './close-on-back.utils';

describe('closeOnBack', () => {
  let location: Location;
  let page: EnvironmentInjector;
  const close = vi.fn();
  const open = () => runInInjectionContext(page, () => closeOnBack(close));

  beforeEach(() => {
    close.mockClear();
    location = TestBed.inject(Location);
    location.go('/journal', 'page=silas', { way: 'silas' });
    page = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  });

  it('closes with Back, and stays on the page', async () => {
    open();
    expect(location.getState()).toMatchObject({ way: 'silas' });
    expect(location.path()).toBe('/journal?page=silas');
    expect(entriesOnTop(location)).toBe(1);

    location.back();
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(location.getState()).toEqual({ way: 'silas' });
    expect(location.path()).toBe('/journal?page=silas');
    expect(entriesOnTop(location)).toBe(0);
  });

  it('leaves no entry behind when it is closed in another way', async () => {
    open()();
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());

    expect(location.getState()).toEqual({ way: 'silas' });
  });

  it('closes at once if the page has gone on in the history', () => {
    const leave = open();
    location.replaceState('/journal', '', { way: 'start' });
    leave();

    expect(close).toHaveBeenCalledOnce();
    expect(location.getState()).toEqual({ way: 'start' });
  });

  it('leaves the history alone when its page goes', async () => {
    open();
    page.destroy();
    expect(entriesOnTop(location)).toBe(1);

    location.back();
    await vi.waitFor(() => expect(entriesOnTop(location)).toBe(0));
    expect(close).not.toHaveBeenCalled();
  });
});
