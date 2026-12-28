import { Location } from '@angular/common';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResizeObserverStubHandle, installResizeObserverStub } from '../testing/resize-observer.stub';
import { keepScrollPlace } from './scroll-place.utils';

const isDrawn = signal(true);

@Component({ template: 'The sheet' })
class SheetStub {
  constructor() {
    keepScrollPlace(isDrawn);
  }
}

@Component({ template: 'Another page' })
class OtherStub {}

describe('keepScrollPlace', () => {
  const scrollTo = vi.fn();
  let harness: RouterTestingHarness;
  let location: Location;
  let sizes: ResizeObserverStubHandle;

  const places = () => scrollTo.mock.calls.map(([{ top }]) => top);
  async function settle(): Promise<void> {
    for (let turn = 0; turn < 4; turn++) {
      await new Promise(resolve => setTimeout(resolve));
      await harness.fixture.whenStable();
    }
  }
  async function go(where: string | number): Promise<void> {
    scrollTo.mockClear();
    if (typeof where === 'string') await harness.navigateByUrl(where);
    else location.historyGo(where);
    await settle();
  }
  async function leaveAt(scrollY: number, to = '/other'): Promise<void> {
    vi.stubGlobal('scrollY', scrollY);
    await go(to);
  }

  beforeEach(async () => {
    sizes = installResizeObserverStub();
    vi.stubGlobal('scrollTo', scrollTo.mockClear());
    isDrawn.set(true);
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: 'sheet', component: SheetStub }, { path: 'other', component: OtherStub }])] });
    TestBed.inject(Router).setUpLocationChangeListener();
    location = TestBed.inject(Location);
    harness = await RouterTestingHarness.create('/sheet');
  });

  afterEach(() => {
    harness.fixture.destroy();
    sizes.restore();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('finds the place again on the way back', async () => {
    await leaveAt(640);
    await go(-1);

    expect(places()).toEqual([640]);
  });

  it('begins at the top when the page is opened anew, and leaves a reload to the browser', async () => {
    expect(places()).toEqual([]);

    await leaveAt(640);
    await go('/sheet');
    expect(places()).toEqual([0]);
  });

  it('waits until there is something to scroll to', async () => {
    await leaveAt(640);
    isDrawn.set(false);
    await go(-1);
    expect(places()).toEqual([]);

    isDrawn.set(true);
    await settle();
    expect(places()).toEqual([640]);
  });

  it('goes there again while the page grows, until somebody moves', async () => {
    await leaveAt(640);
    await go(-1);
    sizes.triggerAll();
    expect(places()).toEqual([640, 640]);

    window.dispatchEvent(new Event('touchstart'));
    sizes.triggerAll();
    expect(places()).toEqual([640, 640]);
  });

  it('holds nobody there after the page was left', async () => {
    await leaveAt(640);
    await go(-1);
    await go('/other');
    sizes.triggerAll();

    expect(places()).toEqual([]);
  });

  it('keeps what else the entry in the history says', async () => {
    await harness.navigateByUrl('/other');
    await TestBed.inject(Router).navigateByUrl('/sheet', { state: { from: 'somewhere' } });
    await leaveAt(640);
    location.historyGo(-1);
    await settle();

    expect(location.getState()).toMatchObject({ from: 'somewhere', scrolledTo: 640 });
  });
});
